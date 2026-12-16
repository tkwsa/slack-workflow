import { html } from "hono/html";
import type { RunResult } from "../workflow/engine.ts";
import { type EditorPageProps, editorPage } from "./editor-page.ts";
import { type IndexPageProps, indexPage } from "./index-page.ts";
import { layout } from "./layout.ts";
import type { Html, Messages } from "./messages.ts";
import { runDetail } from "./runs.ts";

export { type EditorState, formatJson } from "./view-common.ts";

/** 画面を描く関数。文言は messages で切り替える */
/** readOnly なら、作成・保存の操作を出さず、定義は読むだけにする */
export function createViews(t: Messages, { readOnly = false }: { readOnly?: boolean } = {}) {
  const context = { t, readOnly };
  return {
    indexPage(props: IndexPageProps): Html {
      return indexPage(context, props);
    },
    editorPage(props: EditorPageProps): Html {
      return editorPage(context, props);
    },
    runPage(run: RunResult, slackConnected: boolean): Html {
      return layout(
        t,
        t.runTitle(run.workflowName),
        html`<h2>${t.runHeading(html`<a href="/workflows/${run.workflowId}">${run.workflowName}</a>`)}</h2>
          ${runDetail(t, run)}`,
        slackConnected,
      );
    },
    notFoundPage(slackConnected: boolean): Html {
      return layout(
        t,
        t.notFound,
        html`<p>${t.notFoundBody(function (label) {
          return html`<a href="/">${label}</a>`;
        })}</p>`,
        slackConnected,
      );
    },
  };
}

export type Views = ReturnType<typeof createViews>;
