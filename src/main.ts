import { mkdir } from "node:fs/promises";
import { serve } from "@hono/node-server";
import {
  allowedHosts,
  booleanEnv,
  HOST,
  PORT,
  positiveIntEnv,
  WORKFLOWS_DIR,
  workflowEnv,
} from "./env.ts";
import { createAnthropicLlm } from "./llm/anthropic.ts";
import { limitConcurrency } from "./llm/limit.ts";
import { Scheduler, scheduleFromStore } from "./scheduler.ts";
import { createBoltApp, registerHandlers } from "./slack/bolt.ts";
import { slackConfigFromEnv } from "./slack/config.ts";
import { createUiApp } from "./ui/app.ts";
import type { EngineDeps } from "./workflow/engine.ts";
import { RunHistory } from "./workflow/history.ts";
import { createRunner, trackInFlight } from "./workflow/runner.ts";
import { WorkflowStore } from "./workflow/store.ts";
import { directoryFiles } from "./workflow/store-fs.ts";

// 停止の合図から実行中のワークフローを待つ時間（Cloud Run は SIGTERM から 10 秒で強制終了する）
const SHUTDOWN_GRACE_MS = 8000;

const slackConfig = slackConfigFromEnv(process.env);

await mkdir(WORKFLOWS_DIR, { recursive: true });
const store = new WorkflowStore(directoryFiles(WORKFLOWS_DIR));
const history = new RunHistory();
const bolt = slackConfig.ok ? createBoltApp(slackConfig.config) : null;
const engineDeps: EngineDeps = {
  slack: bolt?.poster ?? null,
  fetch,
  env: workflowEnv(process.env),
  llm: limitConcurrency(createAnthropicLlm(), positiveIntEnv("LLM_MAX_CONCURRENCY")),
  llmMaxCallsPerRun: positiveIntEnv("LLM_MAX_CALLS_PER_RUN"),
  workflows(id) {
    return store.workflow(id);
  },
};
const inFlight = trackInFlight(createRunner(engineDeps, history));

const scheduler = new Scheduler(inFlight.run);
await scheduleFromStore(scheduler, store);

// 画面は Slack の接続を待たずに起動する（Slack に出られなくても画面とテスト実行は使える）
let slackConnected = false;
const ui = createUiApp({
  store,
  history,
  run: inFlight.run,
  jobs() {
    return scheduler.jobs();
  },
  slackConnected() {
    return slackConnected;
  },
  allowedHosts: allowedHosts(HOST, PORT),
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
  registerHandlers(bolt.app, store, inFlight.run);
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
