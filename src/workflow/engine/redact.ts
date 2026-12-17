import type { JsonValue } from "../schema.ts";

const SECRET_MASK = "***";

/** 形を変えずに文字列だけ置き換えるので、型はそのまま返す */
export type Redact = <T extends JsonValue>(value: T) => T;

/**
 * env の値を、実行結果（画面とログに出る）で伏せ字にする。
 * url / json フィルタでエスケープされた形も伏せる。短い値は誤爆が多いので対象にしない。
 */
export function redactor(env: Record<string, string>): Redact {
  const secrets = [
    ...new Set(
      Object.values(env)
        .filter(function (value) {
          return value.length >= 4;
        })
        .flatMap(function (value) {
          return [value, encodeURIComponent(value), JSON.stringify(value).slice(1, -1)];
        }),
    ),
  ].sort(function (a, b) {
    return b.length - a.length;
  }); // 包含関係があっても一部が残らないよう、長い順
  function redactText(text: string): string {
    return secrets.reduce(function (masked, secret) {
      return masked.replaceAll(secret, SECRET_MASK);
    }, text);
  }
  function redactValue(value: JsonValue): JsonValue {
    if (typeof value === "string") {
      return redactText(value);
    }
    if (Array.isArray(value)) {
      return value.map(redactValue);
    }
    if (value !== null && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value).map(function ([key, item]) {
          return [key, redactValue(item)];
        }),
      );
    }
    return value;
  }
  return function <T extends JsonValue>(value: T): T {
    return redactValue(value) as T;
  };
}
