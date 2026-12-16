import type { JsonObject, JsonValue, StepType } from "../schema.ts";

export type RunMode = "live" | "test";
export type RunSource = "slack" | "schedule" | "ui";
export type StepStatus = "succeeded" | "failed" | "skipped";

/** skipped になった理由。画面はこれを各言語の文に直す */
export type SkipCause =
  { kind: "previous-failed" } | { kind: "stopped"; by: string } | { kind: "condition-false" };

export function describeSkip(cause: SkipCause): string {
  switch (cause.kind) {
    case "previous-failed":
      return "前のステップが失敗した";
    case "stopped":
      return `${cause.by} で止まった`;
    case "condition-false":
      return "if の条件を満たさない";
  }
}

export type StepResult = {
  id: string;
  type: StepType;
  status: StepStatus;
  /** skipped の理由（ログ向けの日本語の文） */
  reason?: string;
  /** skipped の理由（画面で文言を選ぶため） */
  skip?: SkipCause;
  input?: JsonObject;
  output?: JsonValue;
  error?: string;
  durationMs: number;
  /** loop の、要素ごとのステップの結果 */
  iterations?: { index: number; item: JsonValue; steps: StepResult[] }[];
  /** workflow の、呼んだ先のステップの結果 */
  calls?: StepResult[];
};

export type RunResult = {
  id: string;
  workflowId: string;
  workflowName: string;
  mode: RunMode;
  source: RunSource;
  status: "succeeded" | "failed";
  startedAt: string;
  finishedAt: string;
  trigger: JsonObject;
  steps: StepResult[];
  /** 失敗したときの、失敗したステップと理由 */
  error?: { stepId: string; message: string };
  /** filter で止まったときの、そのステップ */
  stoppedBy?: string;
  /** 失敗して onError を動かしたときの、そのステップの結果 */
  onError?: StepResult[];
};

export type Sequence = {
  results: StepResult[];
  error?: RunResult["error"];
  /** filter で止まったステップ */
  stoppedBy?: string;
};
