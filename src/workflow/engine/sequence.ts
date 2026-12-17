import { evaluate } from "../condition.ts";
import type { JsonObject, Step } from "../schema.ts";
import { runCall } from "./call.ts";
import { runLoop } from "./loop.ts";
import { describeSkip, type Sequence, type SkipCause, type StepResult } from "./result.ts";
import { type Runtime, StepError } from "./runtime.ts";
import { runStep } from "./step.ts";
import { elapsed, failedResult } from "./step-result.ts";

/**
 * 1 回の実行で動かせるステップの数（loop の中と呼んだ先も数え、飛ばしたものは数えない）。
 * loop の中で workflow を呼ぶと回数が掛け算で増えるので、実行全体で止める
 */
export const MAX_STEPS_PER_RUN = 1000;
// onError は steps とは別に数える（失敗した実行では、それぞれ 1000 個まで）

/**
 * ステップを上から順に実行する。失敗したら残りは skipped にして終える。
 * filter が偽になったら、残りは skipped にして（失敗ではなく）終える。
 * 各ステップの生の出力は outputs に書き足し、後続のステップから引けるようにする。
 */
export async function runSequence(
  steps: Step[],
  context: JsonObject,
  outputs: JsonObject,
  runtime: Runtime,
): Promise<Sequence> {
  const { redact } = runtime;
  const sequence: Sequence = { results: [] };
  function skip(step: Step, cause: SkipCause): void {
    sequence.results.push({
      id: step.id,
      type: step.type,
      status: "skipped",
      reason: describeSkip(cause),
      skip: cause,
      durationMs: 0,
    });
  }
  function fail(result: StepResult): void {
    sequence.results.push(result);
    sequence.error = { stepId: result.id, message: result.error ?? "" };
  }

  for (const step of steps) {
    if (sequence.error !== undefined) {
      skip(step, { kind: "previous-failed" });
      continue;
    }
    if (sequence.stoppedBy !== undefined) {
      skip(step, { kind: "stopped", by: sequence.stoppedBy });
      continue;
    }
    const begin = performance.now();
    try {
      if (step.if !== undefined && !evaluate(step.if, context)) {
        skip(step, { kind: "condition-false" });
        continue;
      }
      runtime.stepsRun += 1;
      if (runtime.stepsRun > MAX_STEPS_PER_RUN) {
        throw new StepError(`1 回の実行で動かせるステップは ${MAX_STEPS_PER_RUN} 個まで`, {});
      }
      if (step.type === "loop" || step.type === "workflow") {
        const result =
          step.type === "loop"
            ? await runLoop(step, context, outputs, runtime)
            : await runCall(step, context, outputs, runtime);
        if (result.status === "failed") {
          fail(result);
        } else {
          sequence.results.push(result);
        }
        continue;
      }
      const { input, output, stop } = await runStep(step, context, runtime);
      // 後続のステップには生の値を渡し、結果に残すものだけ伏せ字にする
      outputs[step.id] = output;
      sequence.results.push({
        id: step.id,
        type: step.type,
        status: "succeeded",
        input: redact(input),
        output: redact(output),
        durationMs: elapsed(begin),
      });
      if (stop) {
        sequence.stoppedBy = step.id;
      }
    } catch (caught) {
      fail(failedResult(step, caught, begin, redact));
    }
  }
  return sequence;
}
