import type { RunResult, StepResult } from "../workflow/engine.ts";
import type { Step, Workflow } from "../workflow/schema.ts";

export type NodeStatus = StepResult["status"];

/** loop の中の 1 ステップの状態。どこかの要素で失敗していれば failed、どこかで動いていれば succeeded */
function innerStatus(iterations: StepResult["iterations"], id: string): NodeStatus | undefined {
  const results = (iterations ?? []).flatMap(function (iteration) {
    return iteration.steps.filter(function (step) {
      return step.id === id;
    });
  });
  for (const status of ["failed", "succeeded", "skipped"] as const) {
    if (
      results.some(function (result) {
        return result.status === status;
      })
    ) {
      return status;
    }
  }
  return undefined;
}

function collect(
  statuses: Map<string, NodeStatus>,
  steps: Step[],
  results: StepResult[],
  prefix: string,
): void {
  steps.forEach(function (step, index) {
    const path = `${prefix}.${index}`;
    const result = results.find(function (candidate) {
      return candidate.id === step.id;
    });
    if (result === undefined) {
      return;
    }
    statuses.set(path, result.status);
    if (step.type === "loop") {
      step.steps.forEach(function (inner, innerIndex) {
        const status = innerStatus(result.iterations, inner.id);
        if (status !== undefined) {
          statuses.set(`${path}.steps.${innerIndex}`, status);
        }
      });
    }
  });
}

/** 実行結果を、グラフのノード（path）ごとの状態にする。結果に無いノードは含めない */
export function runStatuses(workflow: Workflow, run: RunResult): Map<string, NodeStatus> {
  const statuses = new Map<string, NodeStatus>([["trigger", "succeeded"]]);
  collect(statuses, workflow.steps, run.steps, "steps");
  if (workflow.onError !== undefined && run.onError !== undefined) {
    collect(statuses, workflow.onError, run.onError, "onError");
  }
  return statuses;
}
