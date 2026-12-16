import type { Context } from "hono";
import { parseWorkflow, type Workflow } from "../workflow/schema.ts";
import { sampleInput } from "../workflow/trigger-input.ts";
import { parsePayload, readForm } from "./form.ts";
import type { Messages } from "./messages.ts";
import type { UiRoutesDeps } from "./routes-deps.ts";
import { type EditorState, formatJson } from "./view-common.ts";
import type { Views } from "./views.ts";

/** 編集画面を描く関数と、そこからの保存・テスト実行 */
export function createEditor(deps: UiRoutesDeps, t: Messages, views: Views) {
  const { store, history } = deps;
  const readOnly = deps.readOnly ?? false;

  function render(
    c: Context,
    id: string | null,
    workflow: Workflow | null,
    state: EditorState,
    status: 200 | 422 = 200,
  ) {
    return c.html(
      views.editorPage({
        id,
        workflow,
        state,
        runs: id === null ? [] : history.list(id),
        slackConnected: deps.slackConnected(),
        testRunNote: deps.testRunNote,
      }),
      status,
    );
  }

  /** 保存前の定義で（読み取り専用なら保存されている定義で）、Slack へは投稿せずに動かす */
  async function testRun(c: Context, id: string | null) {
    const form = await readForm(c);
    if (readOnly) {
      const entry = id === null ? null : await store.get(id);
      if (entry === null) {
        return c.html(views.notFoundPage(deps.slackConnected()), 404);
      }
      form.source = entry.source;
      // 詳細画面と同じ判定にする（ファイル名と id が食い違う定義などは動かさない）
      if (!entry.ok) {
        return render(c, id, null, { ...form, errors: entry.errors }, 422);
      }
    }
    const parsed = parseWorkflow(form.source);
    if (!parsed.ok) {
      return render(c, id, null, { ...form, errors: parsed.errors }, 422);
    }
    const payload = parsePayload(form.payload);
    if (!payload.ok) {
      return render(c, id, parsed.workflow, { ...form, errors: [t.payloadNotObject] }, 422);
    }
    const trigger = payload.value ?? sampleInput(parsed.workflow.trigger);
    const run = await deps.run(parsed.workflow, trigger, { mode: "test", source: "ui" });
    return render(c, id, parsed.workflow, {
      source: form.source,
      payload: formatJson(trigger),
      testRun: run,
    });
  }

  /** 定義を保存する。id が null なら新しく作る。保存できたら詳細画面へ移る */
  async function save(c: Context, id: string | null) {
    const form = await readForm(c);
    const result =
      id === null ? await store.create(form.source) : await store.update(id, form.source);
    if (!result.ok) {
      return render(c, id, null, { ...form, errors: result.errors }, 422);
    }
    return c.redirect(`/workflows/${result.workflow.id}?saved=1`, 303);
  }

  return { render, testRun, save };
}
