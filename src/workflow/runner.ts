import {
  dryRunSlack,
  dryRunSleep,
  type EngineDeps,
  type RunMode,
  type RunResult,
  type RunSource,
  runWorkflow,
} from "./engine.ts";
import type { RunHistory } from "./history.ts";
import type { JsonObject, Workflow } from "./schema.ts";

export type Runner = (
  workflow: Workflow,
  trigger: JsonObject,
  options: { mode: RunMode; source: RunSource },
) => Promise<RunResult>;

/**
 * 実行中のワークフローを数え、停止するときに終わるのを待てるようにする。
 * drain は、すべて終わるか timeoutMs が過ぎたら返る
 */
export function trackInFlight(run: Runner): {
  run: Runner;
  drain: (timeoutMs: number) => Promise<void>;
} {
  const running = new Set<Promise<RunResult>>();
  return {
    run(workflow, trigger, options) {
      const promise = run(workflow, trigger, options);
      running.add(promise);
      function forget() {
        return running.delete(promise);
      }
      promise.then(forget, forget);
      return promise;
    },
    async drain(timeoutMs) {
      if (running.size === 0) {
        return;
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<void>(function (done) {
        timer = setTimeout(done, timeoutMs);
      });
      await Promise.race([
        Promise.allSettled([...running]).then(function () {
          return undefined;
        }),
        timeout,
      ]);
      clearTimeout(timer);
    },
  };
}

/** onError のステップが失敗していれば、ログに足す文（失敗の通知が届かなかったことを残す） */
function onErrorFailure(run: RunResult): string {
  const failed = run.onError?.find(function (step) {
    return step.status === "failed";
  });
  return failed === undefined ? "" : ` onError failed (${failed.id}: ${failed.error ?? ""})`;
}

/**
 * 実行して履歴に残し、結果をログに出す。
 * テスト実行では Slack と wait、GET 以外の http を dry-run に差し替える（GET の http と llm は実際にリクエストする）。
 */

export function createRunner(deps: EngineDeps, history: RunHistory): Runner {
  const testDeps: EngineDeps = {
    ...deps,
    slack: dryRunSlack,
    sleep: dryRunSleep,
    dryRunWrites: true,
  };
  return async function (workflow, trigger, options) {
    const run = await runWorkflow(
      workflow,
      trigger,
      options,
      options.mode === "test" ? testDeps : deps,
    );
    history.add(run);
    console.info(
      `[run] ${workflow.id} ${run.mode}/${run.source} ${run.status}` +
        (run.error === undefined ? "" : ` (${run.error.stepId}: ${run.error.message})`) +
        onErrorFailure(run),
    );
    return run;
  };
}
