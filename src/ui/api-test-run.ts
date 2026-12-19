import type { Context } from "hono";
import { parseWorkflow } from "../workflow/schema.ts";
import { isObject } from "../workflow/template.ts";
import { sampleInput } from "../workflow/trigger-input.ts";
import { readJsonBody, sourceOf, type TestRunBody } from "./api-body.ts";
import type { UiRoutesDeps } from "./routes-deps.ts";

/** 定義のソースを決める。読み取り専用なら、送られた定義ではなく保存されている定義で動かす */
async function resolveSource(
  deps: UiRoutesDeps,
  body: TestRunBody,
): Promise<{ source: string } | { status: 403 | 404 | 422; errors: string[] }> {
  if (!(deps.readOnly ?? false)) {
    const source = sourceOf(body);
    return source === null ? { status: 422, errors: ["source"] } : { source };
  }
  // 新しい定義（保存されていない定義）は動かさない
  if (typeof body.id !== "string") {
    return { status: 403, errors: ["read-only"] };
  }
  const entry = await deps.store.get(body.id);
  if (entry === null) {
    return { status: 404, errors: ["not found"] };
  }
  // 詳細と同じ判定にする（ファイル名と id が食い違う定義などは動かさない）
  return entry.ok ? { source: entry.source } : { status: 422, errors: entry.errors };
}

/** 保存前の定義で（読み取り専用なら保存されている定義で）、Slack へは投稿せずに動かす */
export function createTestRun(deps: UiRoutesDeps) {
  return async function testRun(c: Context) {
    const body = (await readJsonBody<TestRunBody>(c)) ?? {};
    const resolved = await resolveSource(deps, body);
    if ("errors" in resolved) {
      return c.json({ errors: resolved.errors }, resolved.status);
    }
    const parsed = parseWorkflow(resolved.source);
    if (!parsed.ok) {
      return c.json({ errors: parsed.errors }, 422);
    }
    const payload = body.payload ?? null;
    if (payload !== null && !isObject(payload)) {
      return c.json({ errors: ["payload"] }, 422);
    }
    const trigger = payload ?? sampleInput(parsed.workflow.trigger);
    const run = await deps.run(parsed.workflow, trigger, { mode: "test", source: "ui" });
    return c.json(run);
  };
}
