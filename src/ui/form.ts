import type { Context } from "hono";
import type { JsonObject, JsonValue, Workflow } from "../workflow/schema.ts";
import { isObject } from "../workflow/template.ts";
import { sampleInput } from "../workflow/trigger-input.ts";
import { formatJson } from "./view-common.ts";

export function samplePayload(workflow: Workflow | null): string {
  return workflow === null ? "" : formatJson(sampleInput(workflow.trigger));
}

export async function readForm(c: Context): Promise<{ source: string; payload: string }> {
  const body = await c.req.parseBody();
  const source = typeof body.source === "string" ? body.source : "";
  const payload = typeof body.payload === "string" ? body.payload : "";
  // textarea の送信は CRLF になるので、YAML ファイルの改行に合わせる
  return { source: source.replaceAll("\r\n", "\n"), payload: payload.replaceAll("\r\n", "\n") };
}

/** 空なら null（サンプル入力を使う） */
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
