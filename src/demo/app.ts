import { Hono } from "hono";
import { Scheduler, scheduleFromStore } from "../scheduler.ts";
import { createStudioApi } from "../ui/api.ts";
import { dryRunSlack, dryRunSleep, type EngineDeps } from "../workflow/engine.ts";
import { RunHistory } from "../workflow/history.ts";
import { createRunner } from "../workflow/runner.ts";
import { WorkflowStore } from "../workflow/store.ts";
import { memoryFiles } from "../workflow/store-files.ts";
import { demoFetch, demoLlm } from "./fakes.ts";

/**
 * ブラウザの中だけで動く Studio の API（/api 以下）。定義はメモリに置き（再読み込みで元に戻る）、
 * Slack への投稿・待機・HTTP・LLM はどれも外に出ない作り物にする。
 * sources は id → YAML。stop で定期実行の登録を外す。
 */
export async function createDemoApp(
  sources: Record<string, string>,
): Promise<{ app: Hono; stop: () => void }> {
  const store = new WorkflowStore(memoryFiles(sources));
  const history = new RunHistory();
  const deps: EngineDeps = {
    slack: dryRunSlack,
    sleep: dryRunSleep,
    fetch: demoFetch,
    llm: demoLlm,
    env: {},
    workflows(id) {
      return store.workflow(id);
    },
  };
  const run = createRunner(deps, history);
  // 定期実行の次回時刻を画面に出すために登録する。時刻が来ても投稿は作り物のまま
  const scheduler = new Scheduler(run);
  await scheduleFromStore(scheduler, store);
  const api = createStudioApi({
    store,
    history,
    run,
    jobs() {
      return scheduler.jobs();
    },
    slackConnected() {
      return false;
    },
    locale: "en",
    testRunNote:
      "Test runs use the unsaved definition. In this demo nothing leaves your browser: slack.post, wait, http and llm all return simulated results, and http requests other than GET are skipped as in a real test run.",
  });
  const app = new Hono();
  app.route("/api", api);
  return {
    app,
    stop() {
      return scheduler.stop();
    },
  };
}
