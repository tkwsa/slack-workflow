import type { StepType } from "../../workflow/schema.ts";

/** フォームの入力の種類。json はオブジェクトや配列（条件・ヘッダーなど）を JSON で書く */
export type FieldKind = "text" | "multiline" | "number" | "boolean" | "select" | "json";

export type FieldSpec = { key: string; kind: FieldKind; options?: string[] };

const CONDITION: FieldSpec = { key: "condition", kind: "json" };

/** ステップの種類ごとに、フォームに出す項目（id と if は全種類に共通なので含めない） */
export const STEP_FIELDS: Record<StepType, FieldSpec[]> = {
  template: [{ key: "text", kind: "multiline" }],
  http: [
    { key: "method", kind: "select", options: ["GET", "POST", "PUT", "PATCH", "DELETE"] },
    { key: "url", kind: "text" },
    { key: "headers", kind: "json" },
    { key: "body", kind: "multiline" },
    { key: "sendInTest", kind: "boolean" },
  ],
  "slack.post": [
    { key: "channel", kind: "text" },
    { key: "text", kind: "multiline" },
    { key: "thread", kind: "boolean" },
  ],
  set: [{ key: "values", kind: "json" }],
  filter: [CONDITION],
  fail: [{ key: "message", kind: "text" }],
  list: [
    { key: "items", kind: "text" },
    { key: "unique", kind: "json" },
    { key: "sort", kind: "json" },
    { key: "limit", kind: "number" },
    { key: "pluck", kind: "text" },
  ],
  workflow: [
    { key: "workflow", kind: "text" },
    { key: "input", kind: "json" },
  ],
  datetime: [
    { key: "value", kind: "text" },
    { key: "add", kind: "json" },
    { key: "timezone", kind: "text" },
  ],
  wait: [{ key: "seconds", kind: "number" }],
  llm: [
    { key: "prompt", kind: "multiline" },
    { key: "system", kind: "multiline" },
    { key: "model", kind: "text" },
    { key: "effort", kind: "select", options: ["", "low", "medium", "high", "xhigh", "max"] },
    { key: "maxTokens", kind: "number" },
    { key: "timeoutSeconds", kind: "number" },
    { key: "maxRetries", kind: "number" },
  ],
  loop: [{ key: "items", kind: "text" }],
};

export const STEP_TYPES = Object.keys(STEP_FIELDS) as StepType[];

/** 足したばかりのステップの中身。そのままで定義として正しい値にする */
const DEFAULTS: Record<StepType, Record<string, unknown>> = {
  template: { text: "" },
  http: { method: "GET", url: "https://example.com" },
  "slack.post": { text: "Hello" },
  set: { values: { key: "value" } },
  filter: { condition: { value: "{{ trigger.text }}", exists: true } },
  fail: { message: "stopped" },
  list: { items: "{{ trigger.items }}", limit: 10 },
  workflow: { workflow: "my-workflow" },
  datetime: { timezone: "UTC" },
  wait: { seconds: 1 },
  llm: { prompt: "{{ trigger.text }}" },
  loop: {
    items: "{{ trigger.items }}",
    steps: [{ id: "each-item", type: "template", text: "{{ item }}" }],
  },
};

/** 種類と id から新しいステップを作る。loop の中のステップの id も taken と重ならないようにする */
export function newStep(type: StepType, taken: Set<string>): Record<string, unknown> {
  const id = uniqueId(type.replace(".", "-"), taken);
  const step = { id, type, ...DEFAULTS[type] };
  if (type === "loop") {
    const inner = uniqueId("each-item", new Set([...taken, id]));
    return { ...step, steps: [{ id: inner, type: "template", text: "{{ item }}" }] };
  }
  return step;
}

/** base、base-2、base-3 … のうち、まだ使っていない最初のもの */
export function uniqueId(base: string, taken: Set<string>): string {
  if (!taken.has(base)) {
    return base;
  }
  for (let n = 2; ; n++) {
    if (!taken.has(`${base}-${n}`)) {
      return `${base}-${n}`;
    }
  }
}
