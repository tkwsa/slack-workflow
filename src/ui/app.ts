import { type Context, Hono } from "hono";
import { csrf } from "hono/csrf";
import type { ScheduledJob } from "../scheduler.ts";
import type { RunHistory } from "../workflow/history.ts";
import type { Runner } from "../workflow/runner.ts";
import {
  type JsonObject,
  type JsonValue,
  parseWorkflow,
  type Workflow,
} from "../workflow/schema.ts";
import type { WorkflowStore } from "../workflow/store.ts";
import { isObject } from "../workflow/template.ts";
import { sampleInput } from "../workflow/trigger-input.ts";
import { type Locale, MESSAGES } from "./messages.ts";
import { createViews, type EditorState, formatJson } from "./views.ts";

export type UiRoutesDeps = {
  store: WorkflowStore;
  history: RunHistory;
  run: Runner;
  jobs: () => ScheduledJob[];
  /** 画面を出す時点で Slack につながっているか（接続は画面の起動を待たずに進む） */
  slackConnected: () => boolean;
  /** 画面の言語。省略時は日本語 */
  locale?: Locale;
  /** 編集画面に出す、テスト実行で何が実際に起きるかの説明。省略時はサーバーでの動き */
  testRunNote?: string;
  /**
   * 読み取り専用にする。定義の作成・保存を受け付けず、テスト実行は保存されている定義で動かす
   * （送られた定義で動かすと、画面から任意の定義を実行できてしまうため）
   */
  readOnly?: boolean;
};

export type UiDeps = UiRoutesDeps & {
  /** 受け付ける Host（`127.0.0.1:3000` など） */
  allowedHosts: string[];
};

function samplePayload(workflow: Workflow | null): string {
  return workflow === null ? "" : formatJson(sampleInput(workflow.trigger));
}

async function readForm(c: Context): Promise<{ source: string; payload: string }> {
  const body = await c.req.parseBody();
  const source = typeof body.source === "string" ? body.source : "";
  const payload = typeof body.payload === "string" ? body.payload : "";
  // textarea の送信は CRLF になるので、YAML ファイルの改行に合わせる
  return { source: source.replaceAll("\r\n", "\n"), payload: payload.replaceAll("\r\n", "\n") };
}

/** URL は既定のポート（80 / 443）を省くので、比較のために補う */
function hostWithPort(url: URL): string {
  return url.port === "" ? `${url.hostname}:${url.protocol === "https:" ? 443 : 80}` : url.host;
}

/** 空なら null（サンプル入力を使う） */
function parsePayload(payload: string): { ok: true; value: JsonObject | null } | { ok: false } {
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

/**
 * サーバーで配る画面。認証なしのローカル画面なので、他サイトから定義を書き換えられないようにする。
 * DNS リバインディング（攻撃者のドメインを 127.0.0.1 に向ける）では Origin も同一になり
 * CSRF の判定をすり抜けるので、先に Host を許可リストで確かめる
 */
export function createUiApp(deps: UiDeps): Hono {
  const allowedHosts = new Set(deps.allowedHosts);
  const app = new Hono();
  app.use(async function (c, next) {
    if (!allowedHosts.has(hostWithPort(new URL(c.req.url)))) {
      return c.text("Forbidden host", 403);
    }
    await next();
  });
  app.use(csrf());
  app.route("/", createUiRoutes(deps));
  return app;
}

/**
 * ワークフローの一覧・閲覧・編集・テスト実行の画面。Host と CSRF の確認は含まない。
 * ネットワークに出すときは createUiApp を使う（ブラウザの中で動かすデモはこちらを直接使う）
 */
export function createUiRoutes(deps: UiRoutesDeps): Hono {
  const { store, history } = deps;
  const t = MESSAGES[deps.locale ?? "ja"];
  const readOnly = deps.readOnly ?? false;
  const { indexPage, editorPage, runPage, notFoundPage } = createViews(t, { readOnly });
  const newWorkflow = parseWorkflow(t.newWorkflowSource);
  const app = new Hono();

  function renderEditor(
    c: Context,
    id: string | null,
    workflow: Workflow | null,
    state: EditorState,
    status: 200 | 422 = 200,
  ) {
    return c.html(
      editorPage({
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
        return c.html(notFoundPage(deps.slackConnected()), 404);
      }
      form.source = entry.source;
      // 詳細画面と同じ判定にする（ファイル名と id が食い違う定義などは動かさない）
      if (!entry.ok) {
        return renderEditor(c, id, null, { ...form, errors: entry.errors }, 422);
      }
    }
    const parsed = parseWorkflow(form.source);
    if (!parsed.ok) {
      return renderEditor(c, id, null, { ...form, errors: parsed.errors }, 422);
    }
    const payload = parsePayload(form.payload);
    if (!payload.ok) {
      return renderEditor(c, id, parsed.workflow, { ...form, errors: [t.payloadNotObject] }, 422);
    }
    const trigger = payload.value ?? sampleInput(parsed.workflow.trigger);
    const run = await deps.run(parsed.workflow, trigger, { mode: "test", source: "ui" });
    return renderEditor(c, id, parsed.workflow, {
      source: form.source,
      payload: formatJson(trigger),
      testRun: run,
    });
  }

  app.get("/", async function (c) {
    return c.html(
      indexPage({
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
    return renderEditor(c, null, workflow, {
      source: t.newWorkflowSource,
      payload: samplePayload(workflow),
    });
  });

  app.post("/new", async function (c) {
    const form = await readForm(c);
    const result = await store.create(form.source);
    if (!result.ok) {
      return renderEditor(c, null, null, { ...form, errors: result.errors }, 422);
    }
    return c.redirect(`/workflows/${result.workflow.id}?saved=1`, 303);
  });

  app.post("/new/test", function (c) {
    return testRun(c, null);
  });

  app.get("/workflows/:id", async function (c) {
    const entry = await store.get(c.req.param("id"));
    if (entry === null) {
      return c.html(notFoundPage(deps.slackConnected()), 404);
    }
    const workflow = entry.ok ? entry.workflow : null;
    return renderEditor(c, entry.id, workflow, {
      source: entry.source,
      payload: samplePayload(workflow),
      errors: entry.ok ? undefined : entry.errors,
      notice: c.req.query("saved") === undefined ? undefined : t.saved,
    });
  });

  app.post("/workflows/:id", async function (c) {
    const id = c.req.param("id");
    const form = await readForm(c);
    const result = await store.update(id, form.source);
    if (!result.ok) {
      return renderEditor(c, id, null, { ...form, errors: result.errors }, 422);
    }
    return c.redirect(`/workflows/${id}?saved=1`, 303);
  });

  app.post("/workflows/:id/test", function (c) {
    return testRun(c, c.req.param("id"));
  });

  app.get("/runs/:id", function (c) {
    const run = history.get(c.req.param("id"));
    if (run === undefined) {
      return c.html(notFoundPage(deps.slackConnected()), 404);
    }
    return c.html(runPage(run, deps.slackConnected()));
  });

  return app;
}
