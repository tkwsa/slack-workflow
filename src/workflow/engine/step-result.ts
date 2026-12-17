import type { JsonObject, JsonValue, Step } from "../schema.ts";
import type { Redact } from "./redact.ts";
import type { StepResult } from "./result.ts";
import { StepError } from "./runtime.ts";

// ステップの結果を作る。結果に残す値は伏せ字にする

export function elapsed(begin: number): number {
  return Math.round(performance.now() - begin);
}

export function succeededResult(
  step: Step,
  input: JsonObject,
  output: JsonValue,
  begin: number,
  redact: Redact,
): StepResult {
  return {
    id: step.id,
    type: step.type,
    status: "succeeded",
    input: redact(input),
    output: redact(output),
    durationMs: elapsed(begin),
  };
}

export function failedResult(
  step: Step,
  caught: unknown,
  begin: number,
  redact: Redact,
): StepResult {
  const result: StepResult = {
    id: step.id,
    type: step.type,
    status: "failed",
    error: redact((caught as Error).message),
    durationMs: elapsed(begin),
  };
  if (caught instanceof StepError) {
    result.input = redact(caught.input);
    if (caught.output !== undefined) {
      result.output = redact(caught.output);
    }
  }
  return result;
}
