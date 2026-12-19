import { formatJson } from "../format.ts";
import type { FieldKind } from "./step-catalog.ts";

/** フォームに出す文字列。オブジェクトや配列は整形した JSON にする */
export function toText(kind: FieldKind, value: unknown): string {
  if (value === undefined || value === null) {
    return "";
  }
  if (kind === "json") {
    return formatJson(value);
  }
  return typeof value === "string" ? value : String(value);
}

/**
 * フォームの文字列を YAML に書く値にする。空なら undefined（項目を消す）。
 * 数値は読めなければ文字列のまま書く（定義の検証でエラーとして出る）。JSON が読めなければ ok: false
 */
export function fromText(
  kind: FieldKind,
  text: string,
): { ok: true; value: unknown } | { ok: false } {
  if (text.trim() === "") {
    return { ok: true, value: undefined };
  }
  if (kind === "number") {
    const number = Number(text);
    return { ok: true, value: Number.isFinite(number) ? number : text };
  }
  if (kind !== "json") {
    return { ok: true, value: text };
  }
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}
