import type { JsonObject, JsonValue, Step, Workflow } from "../schema.ts";
import { resolve } from "../template.ts";
import type { EngineDeps } from "./deps.ts";
import type { Redact } from "./redact.ts";
import type { Sequence } from "./result.ts";

/** stop が true なら、残りのステップを飛ばして（失敗ではなく）終える */
export type StepOutcome = { input: JsonObject; output: JsonValue; stop?: true };

/** 入力や途中の出力を結果に残すための例外 */
export class StepError extends Error {
  readonly input: JsonObject;
  readonly output: JsonValue | undefined;

  constructor(message: string, input: JsonObject, output?: JsonValue) {
    super(message);
    this.input = input;
    this.output = output;
  }
}

export type Runtime = {
  deps: EngineDeps;
  redact: Redact;
  /** この実行で llm を呼んだ回数 */
  llmCalls: number;
  /** 実行中のワークフローの id（最初のものから順に）。workflow ステップの循環を見つけるのに使う */
  callStack: string[];
  /** この実行で動かしたステップの数 */
  stepsRun: number;
  /** この実行の中で読んだ、workflow ステップが呼ぶ定義（loop の中で何度呼んでも読むのは 1 回） */
  called: Map<string, Promise<Workflow | null>>;
  /** 中にステップを持つステップ（loop / workflow）が中を動かすのに使う（runSequence。循環 import を避けて渡す） */
  runSequence: (
    steps: Step[],
    context: JsonObject,
    outputs: JsonObject,
    runtime: Runtime,
  ) => Promise<Sequence>;
};

/** ワークフローを上から動かすときの文脈 */
export function rootContext(trigger: JsonObject, outputs: JsonObject, env: JsonValue): JsonObject {
  return {
    trigger,
    steps: outputs,
    env,
  };
}

/** 配列になるテンプレートを描画し、配列で max 件以内であることを確かめる */
export function resolveItems(template: string, context: JsonObject, max: number): JsonValue[] {
  const items = resolve(template, context);
  const input: JsonObject = { items };
  if (!Array.isArray(items)) {
    throw new StepError("items が配列にならない", input);
  }
  if (items.length > max) {
    throw new StepError(`items が ${max} 件を超える（${items.length} 件）`, input);
  }
  return items;
}
