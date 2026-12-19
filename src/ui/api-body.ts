import type { Context } from "hono";
import type { JsonValue } from "../workflow/schema.ts";

/** 定義を保存するときの本文 */
export type SourceBody = { source?: unknown };

/** 本文の source が文字列ならそれを、でなければ null（JSON の数値などを定義として読ませない） */
export function sourceOf(body: { source?: unknown } | null): string | null {
  return typeof body?.source === "string" ? body.source : null;
}

/** テスト実行の本文。id が null なら新しい定義、payload が null ならサンプル入力で動かす */
export type TestRunBody = { id?: unknown; source?: unknown; payload?: JsonValue };

/**
 * JSON の本文を読む。JSON でない本文（フォームや text/plain）は読まずに null を返す。
 * 他サイトのフォームは JSON を送れない（送るには CORS の事前確認が要る）ので、CSRF の受け口にならない
 */
export async function readJsonBody<T extends object>(c: Context): Promise<T | null> {
  if (!(c.req.header("content-type") ?? "").startsWith("application/json")) {
    return null;
  }
  try {
    const body = (await c.req.json()) as JsonValue;
    return typeof body === "object" && body !== null && !Array.isArray(body) ? (body as T) : null;
  } catch {
    return null;
  }
}
