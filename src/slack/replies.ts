import type { RunResult } from "../workflow/engine.ts";

/**
 * コマンドで動かしたワークフローのうち、失敗を本人に返すものの文。
 * onError が知らせ終えたなら、同じ失敗を本人にもう一度は返さない
 */
export function failureReplies(runs: RunResult[]): string[] {
  return runs.flatMap(function (result) {
    if (result.error === undefined) {
      return [];
    }
    const reported =
      result.onError?.every(function (step) {
        return step.status !== "failed";
      }) === true;
    if (reported) {
      return [];
    }
    return [
      `ワークフロー「${result.workflowName}」が失敗した: ${result.error.stepId} ${result.error.message}`,
    ];
  });
}
