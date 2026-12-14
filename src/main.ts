import { resolve } from "node:path";
import { serve } from "@hono/node-server";
import { Scheduler } from "./scheduler.ts";
import { createBoltApp, registerHandlers } from "./slack/bolt.ts";
import { createUiApp } from "./ui/app.ts";
import { RunHistory } from "./workflow/history.ts";
import { createRunner } from "./workflow/runner.ts";
import { WorkflowStore } from "./workflow/store.ts";

const PORT = Number(process.env.PORT ?? "3000");
// 画面に認証が無いので、既定では手元からしか開けないようにする
const HOST = process.env.HOST ?? "127.0.0.1";
const WORKFLOWS_DIR = resolve(process.env.WORKFLOWS_DIR ?? "workflows");

const botToken = process.env.SLACK_BOT_TOKEN ?? "";
const appToken = process.env.SLACK_APP_TOKEN ?? "";
const slackEnabled = botToken !== "" && appToken !== "";

const store = new WorkflowStore(WORKFLOWS_DIR);
const history = new RunHistory();
const bolt = slackEnabled ? createBoltApp({ botToken, appToken }) : null;
const run = createRunner({ slack: bolt?.poster ?? null, fetch }, history);

const scheduler = new Scheduler(run);
scheduler.reload(await store.workflows());
store.onChange(async () => scheduler.reload(await store.workflows()));

if (bolt === null) {
  console.warn(
    "[slack] SLACK_BOT_TOKEN / SLACK_APP_TOKEN が無いので Slack にはつながない（画面とテスト実行だけ動く）",
  );
} else {
  registerHandlers(bolt.app, store, run);
  await bolt.app.start();
  console.info("[slack] Socket Mode で接続した");
}

const ui = createUiApp({
  store,
  history,
  run,
  jobs: () => scheduler.jobs(),
  slackConnected: bolt !== null,
});
const server = serve({ fetch: ui.fetch, port: PORT, hostname: HOST }, (info) => {
  console.info(`[ui] http://${HOST}:${info.port} （定義: ${WORKFLOWS_DIR}）`);
});

const shutdown = async (): Promise<void> => {
  scheduler.stop();
  server.close();
  await bolt?.app.stop();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
