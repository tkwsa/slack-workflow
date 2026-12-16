import type { JsonValue, LeafStep } from "../schema.ts";
import { lookup } from "../template.ts";

/** パスを省けば要素そのもの、書けば要素の中の値 */
function pick(item: JsonValue, path: string | undefined): JsonValue {
  return path === undefined ? item : (lookup({ item }, `item.${path}`) ?? null);
}

/** 文字列はそのまま、それ以外は JSON にして比べる */
function textKey(value: JsonValue): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}

/**
 * 数値は数値より前に並べて大小で、文字列どうしは符号位置で比べる（型が混ざっても順序が一貫する）。
 * 順序は実行環境の言語に依らない
 */
function compareKeys(a: number | string, b: number | string): number {
  if (typeof a === "number" && typeof b === "number") {
    return a - b;
  }
  if (typeof a === "number") {
    return -1;
  }
  if (typeof b === "number") {
    return 1;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

type ListStep = Extract<LeafStep, { type: "list" }>;

/** list: 重複を除く → 並べ替える → 件数を絞る → 値を取り出す、の順に当てる */
export function transformList(step: ListStep, items: JsonValue[]): JsonValue[] {
  let result = items;
  if (step.unique !== undefined) {
    const path = step.unique === true ? undefined : step.unique;
    const seen = new Set<string>();
    result = result.filter(function (item) {
      const key = JSON.stringify(pick(item, path));
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
  }
  if (step.sort !== undefined) {
    const { by, order } = step.sort;
    const sign = order === "desc" ? -1 : 1;
    // 比べるたびに取り出さないよう、キーは要素ごとに 1 回だけ作る
    const keyed = result.map(function (item) {
      const key = pick(item, by);
      return { item, key: key === null || typeof key === "number" ? key : textKey(key) };
    });
    keyed.sort(function ({ key: left }, { key: right }) {
      // 値の無い要素は、昇順でも降順でも後ろに回す
      if (left === null || right === null) {
        return (left === null ? 1 : 0) - (right === null ? 1 : 0);
      }
      return sign * compareKeys(left, right);
    });
    result = keyed.map(function ({ item }) {
      return item;
    });
  }
  if (step.limit !== undefined) {
    result = result.slice(0, step.limit);
  }
  if (step.pluck !== undefined) {
    const path = step.pluck;
    result = result.map(function (item) {
      return pick(item, path);
    });
  }
  return result;
}
