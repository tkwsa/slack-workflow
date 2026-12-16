import type { JsonObject, WorkflowStep } from "../schema.ts";
import { isObject, resolve } from "../template.ts";
import type { Sequence, StepResult } from "./result.ts";
import { failedResult, type Runtime, rootContext, StepError, succeededResult } from "./runtime.ts";
import { runSequence } from "./sequence.ts";

/** workflow ステップで呼べる深さ（最初のワークフローは数えない） */
export const MAX_WORKFLOW_DEPTH = 5;

/**
 * workflow: 別のワークフローを、input を trigger にして実行する。
 * 呼んだ先の各ステップの出力（`{ <ステップ id>: 出力 }`）をこのステップの出力にする。
 * 呼んだ先のどれかが失敗したら、このステップも失敗にする。
 */
export async function runCall(
  step: WorkflowStep,
  context: JsonObject,
  outputs: JsonObject,
  runtime: Runtime,
): Promise<StepResult> {
  const begin = performance.now();
  const resolved = resolve(step.input, context);
  const input: JsonObject = { workflow: step.workflow, input: resolved };
  function fail(message: string): StepResult {
    return failedResult(step, new StepError(message, input), begin, runtime.redact);
  }
  const { callStack, deps } = runtime;
  if (callStack.includes(step.workflow)) {
    return fail(`呼び出しが循環している（${[...callStack, step.workflow].join(" → ")}）`);
  }
  if (callStack.length > MAX_WORKFLOW_DEPTH) {
    return fail(`ワークフローを呼べる深さは ${MAX_WORKFLOW_DEPTH} 段まで`);
  }
  const { workflows } = deps;
  if (workflows === undefined) {
    return fail("ワークフローを呼ぶ仕組みが未設定");
  }
  let loading = runtime.called.get(step.workflow);
  if (loading === undefined) {
    loading = workflows(step.workflow);
    runtime.called.set(step.workflow, loading);
  }
  const target = await loading;
  if (target === null) {
    return fail(`ワークフロー「${step.workflow}」が無いか、定義が正しくない`);
  }

  const callOutputs: JsonObject = {};
  const callContext = rootContext(
    isObject(resolved) ? resolved : {},
    callOutputs,
    context.env ?? {},
  );
  callStack.push(step.workflow);
  let sequence: Sequence;
  try {
    sequence = await runSequence(target.steps, callContext, callOutputs, runtime);
  } finally {
    callStack.pop();
  }
  if (sequence.error !== undefined) {
    const result = fail(`${step.workflow} の ${sequence.error.stepId}: ${sequence.error.message}`);
    result.calls = sequence.results;
    return result;
  }
  outputs[step.id] = callOutputs;
  // 結果には、呼んだ先の各ステップの（伏せ字にした）出力をそのまま使い、同じ値を二重に持たない
  const output: JsonObject = Object.fromEntries(
    sequence.results.flatMap(function (result) {
      return result.status === "succeeded" && result.output !== undefined
        ? [[result.id, result.output]]
        : [];
    }),
  );
  return {
    ...succeededResult(step, input, {}, begin, runtime.redact),
    output,
    calls: sequence.results,
  };
}
