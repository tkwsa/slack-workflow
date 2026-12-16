import { html } from "hono/html";
import type { RunResult } from "../workflow/engine.ts";
import type { Workflow } from "../workflow/schema.ts";
import { flow } from "./flow.ts";
import { layout } from "./layout.ts";
import type { Html } from "./messages.ts";
import { runDetail, runList } from "./runs.ts";
import type { EditorState, ViewContext } from "./view-common.ts";

export type EditorPageProps = {
  id: string | null;
  workflow: Workflow | null;
  state: EditorState;
  runs: RunResult[];
  slackConnected: boolean;
  /** テスト実行で何が実際に起きるかの説明。省略時は t.testRunNote */
  testRunNote?: string;
};

/** 定義の閲覧・編集とテスト実行の画面。id が null なら新規作成画面 */
export function editorPage({ t, readOnly }: ViewContext, props: EditorPageProps): Html {
  const { id, workflow, state } = props;
  const base = id === null ? "/new" : `/workflows/${id}`;
  const title = workflow?.name ?? id ?? t.newWorkflow;
  return layout(
    t,
    title,
    html`
      <h2>${title}</h2>
      ${workflow?.description === undefined ? "" : html`<p class="muted">${workflow.description}</p>`}
      ${state.notice === undefined ? "" : html`<p class="notice">${state.notice}</p>`}
      ${
        state.errors === undefined
          ? ""
          : html`<div class="errors"><ul>${state.errors.map(function (error) {
              return html`<li>${error}</li>`;
            })}</ul></div>`
      }
      ${readOnly ? html`<p class="muted">${t.readOnlyNote}</p>` : ""}
      ${workflow === null ? "" : flow(t, workflow)}
      <form method="post" action="${base}">
        <div class="grid">
          <div>
            <h2>${t.definition}</h2>
            ${
              readOnly
                ? html`<textarea name="source" rows="24" spellcheck="false" readonly>${state.source}</textarea>`
                : html`<textarea name="source" rows="24" spellcheck="false">${state.source}</textarea>`
            }
          </div>
          <div>
            <h2>${t.testInput}</h2>
            <textarea name="payload" rows="12" spellcheck="false">${state.payload}</textarea>
            <p class="muted">${props.testRunNote ?? (readOnly ? t.testRunNoteReadOnly : t.testRunNote)}</p>
          </div>
        </div>
        <div class="actions">
          ${readOnly ? "" : html`<button class="primary" type="submit">${id === null ? t.create : t.save}</button>`}
          <button type="submit" formaction="${base}/test">${t.testRun}</button>
        </div>
      </form>
      ${state.testRun === undefined ? "" : html`<h2>${t.testResult}</h2>${runDetail(t, state.testRun)}`}
      ${id === null ? "" : html`<h2>${t.recentRuns}</h2>${runList(t, props.runs)}`}`,
    props.slackConnected,
  );
}
