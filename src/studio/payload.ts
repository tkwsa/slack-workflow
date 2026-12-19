import type { JsonObject, JsonValue } from "../workflow/schema.ts";
import { isObject } from "../workflow/template.ts";

/** テスト用のトリガー入力を読む。空なら null（サーバーがサンプル入力を使う） */
export function parsePayload(
  payload: string,
): { ok: true; value: JsonObject | null } | { ok: false } {
  if (payload.trim() === "") {
    return { ok: true, value: null };
  }
  try {
    const value = JSON.parse(payload) as JsonValue;
    if (isObject(value)) {
      return { ok: true, value };
    }
  } catch {
    // 下で失敗として返す
  }
  return { ok: false };
}
