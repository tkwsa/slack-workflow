import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { serve } from "@hono/node-server";
import { createAnthropicLlm } from "./llm/anthropic.ts";
import { limitConcurrency } from "./llm/limit.ts";
import { Scheduler } from "./scheduler.ts";
import { createBoltApp, registerHandlers } from "./slack/bolt.ts";
import { slackConfigFromEnv } from "./slack/config.ts";
import { createUiApp } from "./ui/app.ts";
import type { EngineDeps } from "./workflow/engine.ts";
import { RunHistory } from "./workflow/history.ts";
import { createRunner, trackInFlight } from "./workflow/runner.ts";
import { WorkflowStore } from "./workflow/store.ts";
import { directoryFiles } from "./workflow/store-fs.ts";

const PORT = Number(process.env.PORT ?? "3000");
// 画面に認証が無いので、既定では手元からしか開けないようにする
const HOST = process.env.HOST ?? "127.0.0.1";
const WORKFLOWS_DIR = resolve(process.env.WORKFLOWS_DIR ?? "workflows");
// ワークフローから引ける環境変数。Slack のトークンなどを引けないよう、接頭辞で絞る
const WORKFLOW_ENV_PREFIX = "WF_";
// 停止の合図から実行中のワークフローを待つ時間（Cloud Run は SIGTERM から 10 秒で強制終了する）
const SHUTDOWN_GRACE_MS = 8000;

/** 未設定なら undefined（使う側の既定値になる）。正の整数でなければ起動を止める（上限の書き間違いで青天井にしない） */
function positiveIntEnv(name: string): number | undefined {
  const raw = process.env[name];
  if (raw === undefined || raw === "") {
    return undefined;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} は正の整数にする（${raw}）`);
  }
  return value;
}

/** 未設定なら false。true / false 以外は起動を止める（書き間違いで編集できる画面にしない） */
function booleanEnv(name: string): boolean {
  const raw = process.env[name] ?? "";
  if (raw === "" || raw === "false") {
    return false;
  }
  if (raw === "true") {
    return true;
  }
  throw new Error(`${name} は true か false にする（${raw}）`);
}

const slackConfig = slackConfigFromEnv(process.env);

const workflowEnv = Object.fromEntries(
  Object.entries(process.env).flatMap(function ([key, value]) {
    return key.startsWith(WORKFLOW_ENV_PREFIX) && value !== undefined ? [[key, value]] : [];
  }),
);

await mkdir(WORKFLOWS_DIR, { recursive: true });
const store = new WorkflowStore(directoryFiles(WORKFLOWS_DIR));
const history = new RunHistory();
const bolt = slackConfig.ok ? createBoltApp(slackConfig.config) : null;
const engineDeps: EngineDeps = {
  slack: bolt?.poster ?? null,
  fetch,
  env: workflowEnv,
  llm: limitConcurrency(createAnthropicLlm(), positiveIntEnv("LLM_MAX_CONCURRENCY")),
  llmMaxCallsPerRun: positiveIntEnv("LLM_MAX_CALLS_PER_RUN"),
  workflows(id) {
    return store.workflow(id);
  },
};
const inFlight = trackInFlight(createRunner(engineDeps, history));
const { run } = inFlight;

const scheduler = new Scheduler(run);
scheduler.reload(await store.workflows());
store.onChange(async function () {
  return scheduler.reload(await store.workflows());
});

const allowedHosts = [`127.0.0.1:${PORT}`, `localhost:${PORT}`, `[::1]:${PORT}`];
if (!allowedHosts.includes(`${HOST}:${PORT}`)) {
  allowedHosts.push(`${HOST}:${PORT}`);
}

// 画面は Slack の接続を待たずに起動する（Slack に出られなくても画面とテスト実行は使える）
let slackConnected = false;
const ui = createUiApp({
  store,
  history,
  run,
  jobs() {
    return scheduler.jobs();
  },
  slackConnected() {
    return slackConnected;
  },
  allowedHosts,
  readOnly: booleanEnv("UI_READ_ONLY"),
});
const server = serve({ fetch: ui.fetch, port: PORT, hostname: HOST }, function (info) {
  console.info(`[ui] http://${HOST}:${info.port} （定義: ${WORKFLOWS_DIR}）`);
});

if (bolt === null) {
  const missing = slackConfig.ok ? [] : slackConfig.missing;
  console.warn(
    `[slack] ${missing.join(" / ")} が無いので Slack にはつながない（画面とテスト実行だけ動く）`,
  );
} else {
  registerHandlers(bolt.app, store, run);
  try {
    const started = await bolt.start();
    slackConnected = true;
    console.info(`[slack] ${started}`);
  } catch (error) {
    // HTTP では受け口が開かないまま動き続けると Slack からのリクエストが全部落ちるので、起動を止めて基盤に再起動させる
    if (slackConfig.ok && slackConfig.config.mode === "http") {
      throw error;
    }
    // Socket Mode では、トークンの誤りなどで Slack につながらなくても、画面とテスト実行は使えるようにする
    engineDeps.slack = null;
    console.error("[slack] 接続できなかった（画面とテスト実行だけ動く）:", error);
  }
}

async function shutdown(): Promise<void> {
  scheduler.stop();
  server.close();
  if (slackConnected) {
    await bolt?.app.stop();
  }
  // 動いているワークフローを、基盤が強制終了するまでの猶予の中で待つ
  await inFlight.drain(SHUTDOWN_GRACE_MS);
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
