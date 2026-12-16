import { type JsonObject, type JsonValue, type LoopStep, MAX_LOOP_ITEMS } from "../schema.ts";
import type { StepResult } from "./result.ts";
import { type Runtime, resolveItems, StepError } from "./runtime.ts";
import { failedResult, succeededResult } from "./step-result.ts";

/**
 * loop: 要素ごとに中のステップを順に実行する。中で filter が止めた要素は出力から外す。
 * どれかの要素で失敗したら、その時点で loop ごと失敗にする。
 */
export async function runLoop(
  step: LoopStep,
  context: JsonObject,
  outputs: JsonObject,
  runtime: Runtime,
): Promise<StepResult> {
  const begin = performance.now();
  let items: JsonValue[];
  try {
    items = resolveItems(step.items, context, MAX_LOOP_ITEMS);
  } catch (caught) {
    return failedResult(step, caught, begin, runtime.redact);
  }
  const input: JsonObject = { items };
  function fail(message: string): StepResult {
    return failedResult(step, new StepError(message, input), begin, runtime.redact);
  }

  const iterations: NonNullable<StepResult["iterations"]> = [];
  const output: JsonObject[] = [];
  for (const [index, item] of items.entries()) {
    // 要素ごとの出力は外のステップの出力に重ねて引けるようにし、要素が変わったら捨てる
    const iterationOutputs: JsonObject = { ...outputs };
    const iterationContext: JsonObject = { ...context, steps: iterationOutputs, item, index };
    const sequence = await runtime.runSequence(
      step.steps,
      iterationContext,
      iterationOutputs,
      runtime,
    );
    iterations.push({ index, item: runtime.redact(item), steps: sequence.results });
    if (sequence.error !== undefined) {
      const result = fail(`${index} 件目の ${sequence.error.stepId}: ${sequence.error.message}`);
      result.iterations = iterations;
      return result;
    }
    if (sequence.stoppedBy === undefined) {
      output.push(
        Object.fromEntries(
          step.steps.map(function (inner) {
            return [inner.id, iterationOutputs[inner.id] ?? null];
          }),
        ),
      );
    }
  }
  outputs[step.id] = output;
  return { ...succeededResult(step, input, output, begin, runtime.redact), iterations };
}
