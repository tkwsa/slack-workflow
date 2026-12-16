import { Hono } from "hono";
import { parseWorkflow } from "../workflow/schema.ts";
import { createEditor } from "./editor.ts";
import { samplePayload } from "./form.ts";
import { MESSAGES } from "./messages.ts";
import type { UiRoutesDeps } from "./routes-deps.ts";
import { createViews } from "./views.ts";

/**
 * ワークフローの一覧・閲覧・編集・テスト実行の画面。Host と CSRF の確認は含まない。
 * ネットワークに出すときは createUiApp を使う（ブラウザの中で動かすデモはこちらを直接使う）
 */
export function createUiRoutes(deps: UiRoutesDeps): Hono {
  const { store, history } = deps;
  const t = MESSAGES[deps.locale ?? "ja"];
  const readOnly = deps.readOnly ?? false;
  const views = createViews(t, { readOnly });
  const editor = createEditor(deps, t, views);
  const newWorkflow = parseWorkflow(t.newWorkflowSource);
  const app = new Hono();

  app.get("/", async function (c) {
    return c.html(
      views.indexPage({
        entries: await store.list(),
        runs: history.list(),
        jobs: deps.jobs(),
        slackConnected: deps.slackConnected(),
      }),
    );
  });

  // 読み取り専用では、作成と保存の経路をまとめて断る（テスト実行は下の各ルートで保存済みの定義を使う）
  if (readOnly) {
    app.on(["GET", "POST"], ["/new", "/new/test"], function (c) {
      return c.text(t.readOnly, 403);
    });
    app.post("/workflows/:id", function (c) {
      return c.text(t.readOnly, 403);
    });
  }

  app.get("/new", function (c) {
    const workflow = newWorkflow.ok ? newWorkflow.workflow : null;
    const state = { source: t.newWorkflowSource, payload: samplePayload(workflow) };
    return editor.render(c, null, workflow, state);
  });

  app.post("/new", function (c) {
    return editor.save(c, null);
  });

  app.post("/new/test", function (c) {
    return editor.testRun(c, null);
  });

  app.get("/workflows/:id", async function (c) {
    const entry = await store.get(c.req.param("id"));
    if (entry === null) {
      return c.html(views.notFoundPage(deps.slackConnected()), 404);
    }
    const workflow = entry.ok ? entry.workflow : null;
    return editor.render(c, entry.id, workflow, {
      source: entry.source,
      payload: samplePayload(workflow),
      errors: entry.ok ? undefined : entry.errors,
      notice: c.req.query("saved") === undefined ? undefined : t.saved,
    });
  });

  app.post("/workflows/:id", function (c) {
    return editor.save(c, c.req.param("id"));
  });

  app.post("/workflows/:id/test", function (c) {
    return editor.testRun(c, c.req.param("id"));
  });

  app.get("/runs/:id", function (c) {
    const run = history.get(c.req.param("id"));
    if (run === undefined) {
      return c.html(views.notFoundPage(deps.slackConnected()), 404);
    }
    return c.html(views.runPage(run, deps.slackConnected()));
  });

  return app;
}

export type { UiRoutesDeps } from "./routes-deps.ts";
