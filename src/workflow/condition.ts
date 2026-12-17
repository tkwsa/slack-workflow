import type { Comparison, Condition, JsonObject } from "./schema.ts";
import { render } from "./template.ts";

function toNumber(text: string): number {
  const value = Number(text);
  if (text.trim() === "" || Number.isNaN(value)) {
    throw new Error(`「${text}」は数値として比べられない`);
  }
  return value;
}

function compare(comparison: Comparison, context: JsonObject): boolean {
  const value = render(comparison.value, context);
  switch (comparison.operator) {
    case "equals":
      return value === render(comparison.operand, context);
    case "notEquals":
      return value !== render(comparison.operand, context);
    case "contains":
      return value.includes(render(comparison.operand, context));
    case "matches":
      return new RegExp(comparison.operand).test(value);
    case "gt":
      return toNumber(value) > comparison.operand;
    case "gte":
      return toNumber(value) >= comparison.operand;
    case "lt":
      return toNumber(value) < comparison.operand;
    case "lte":
      return toNumber(value) <= comparison.operand;
    case "exists":
      return (value !== "") === comparison.operand;
  }
}

/**
 * 条件を評価する。値はテンプレートとして描画した文字列で比べる
 * （値が無い・null なら空文字になるので、exists で有無を見られる）。
 */
export function evaluate(condition: Condition, context: JsonObject): boolean {
  if ("all" in condition) {
    return condition.all.every(function (item) {
      return compare(item, context);
    });
  }
  if ("any" in condition) {
    return condition.any.some(function (item) {
      return compare(item, context);
    });
  }
  return compare(condition, context);
}
