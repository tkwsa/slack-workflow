import type { StepType } from "../../workflow/schema.ts";

/** 足したばかりのステップの中身。そのままで定義として正しい値にする（loop の中のステップは newStep が作る） */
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
  loop: { items: "{{ trigger.items }}" },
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
