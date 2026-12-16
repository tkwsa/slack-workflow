import type { Comparison, Condition, Step } from "../workflow/schema.ts";
import type { Messages } from "./messages.ts";
import { type Field, formatJson, opt } from "./view-common.ts";

function describeComparison({ value, operator, operand }: Comparison): string {
  return `${value} ${operator} ${String(operand)}`;
}

function describeCondition(t: Messages, condition: Condition): string {
  if ("all" in condition) {
    return condition.all.map(describeComparison).join(t.and);
  }
  if ("any" in condition) {
    return condition.any.map(describeComparison).join(t.or);
  }
  return describeComparison(condition);
}

function typeFields(t: Messages, step: Step): Field[] {
  switch (step.type) {
    case "template":
      return [["text", step.text]];
    case "http":
      return [
        ["request", `${step.method} ${step.url}`],
        ...opt("body", step.body),
        ...opt("sendInTest", step.sendInTest ? "true" : undefined),
      ];
    case "slack.post":
      return [
        ["channel", step.channel ?? t.triggerChannel],
        ["text", step.text],
        ...opt("thread", step.thread ? t.replyInThread : undefined),
      ];
    case "set":
      return [["values", formatJson(step.values)]];
    case "filter":
      return [[t.filterCondition, describeCondition(t, step.condition)]];
    case "fail":
      return [["message", step.message]];
    case "list":
      return [
        ["items", step.items],
        ...opt("unique", step.unique === true ? t.listItem : step.unique),
        ...opt(
          "sort",
          step.sort === undefined ? undefined : `${step.sort.by ?? t.listItem} ${step.sort.order}`,
        ),
        ...opt("limit", step.limit?.toString()),
        ...opt("pluck", step.pluck),
      ];
    case "workflow":
      return [
        ["workflow", step.workflow],
        ...opt("input", Object.keys(step.input).length === 0 ? undefined : formatJson(step.input)),
      ];
    case "datetime":
      return [
        ["value", step.value ?? t.now],
        ...opt("add", step.add === undefined ? undefined : formatJson(step.add)),
        ["timezone", step.timezone],
      ];
    case "wait":
      return [["seconds", String(step.seconds)]];
    case "llm":
      return [["model", step.model], ...opt("system", step.system), ["prompt", step.prompt]];
    case "loop":
      return [["items", step.items]];
  }
}

/** フロー図のステップに並べる項目 */
export function stepFields(t: Messages, step: Step): Field[] {
  return [
    ...opt("if", step.if === undefined ? undefined : describeCondition(t, step.if)),
    ...typeFields(t, step),
  ];
}
