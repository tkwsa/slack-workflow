import type { StepType } from "../../workflow/schema.ts";

/** フォームの入力の種類。json はオブジェクトや配列（条件・ヘッダーなど）を JSON で書く */
export type FieldKind = "text" | "multiline" | "number" | "boolean" | "select" | "json";

/**
 * template はテンプレートとして描画する項目（{{ }} を入れるメニューを出す）。
 * required は省けない文字列の項目（空にしても項目を消さず "" を書く）
 */
export type FieldSpec = {
  key: string;
  kind: FieldKind;
  options?: string[];
  template?: true;
  required?: true;
};

const CONDITION: FieldSpec = { key: "condition", kind: "json" };

/** ステップの種類ごとに、フォームに出す項目（id と if は全種類に共通なので含めない） */
export const STEP_FIELDS: Record<StepType, FieldSpec[]> = {
  template: [{ key: "text", kind: "multiline", template: true, required: true }],
  http: [
    { key: "method", kind: "select", options: ["GET", "POST", "PUT", "PATCH", "DELETE"] },
    { key: "url", kind: "text", template: true, required: true },
    { key: "headers", kind: "json" },
    { key: "body", kind: "multiline", template: true },
    { key: "sendInTest", kind: "boolean" },
  ],
  "slack.post": [
    { key: "channel", kind: "text", template: true },
    { key: "text", kind: "multiline", template: true, required: true },
    { key: "thread", kind: "boolean" },
  ],
  set: [{ key: "values", kind: "json" }],
  filter: [CONDITION],
  fail: [{ key: "message", kind: "text", template: true, required: true }],
  list: [
    { key: "items", kind: "text", template: true, required: true },
    { key: "unique", kind: "json" },
    { key: "sort", kind: "json" },
    { key: "limit", kind: "number" },
    { key: "pluck", kind: "text" },
  ],
  workflow: [
    { key: "workflow", kind: "text", required: true },
    { key: "input", kind: "json" },
  ],
  datetime: [
    { key: "value", kind: "text", template: true },
    { key: "add", kind: "json" },
    { key: "timezone", kind: "text" },
  ],
  wait: [{ key: "seconds", kind: "number" }],
  llm: [
    { key: "prompt", kind: "multiline", template: true, required: true },
    { key: "system", kind: "multiline", template: true },
    { key: "model", kind: "text" },
    { key: "effort", kind: "select", options: ["", "low", "medium", "high", "xhigh", "max"] },
    { key: "maxTokens", kind: "number" },
    { key: "timeoutSeconds", kind: "number" },
    { key: "maxRetries", kind: "number" },
  ],
  loop: [{ key: "items", kind: "text", template: true, required: true }],
};

export const STEP_TYPES = Object.keys(STEP_FIELDS) as StepType[];
