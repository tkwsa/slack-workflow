import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, it } from "node:test";
import type { Hono } from "hono";
import { createUiApp } from "../src/ui/app.ts";
import type { RunResult } from "../src/workflow/engine.ts";
import { RunHistory } from "../src/workflow/history.ts";
import { createRunner } from "../src/workflow/runner.ts";
import { WorkflowStore } from "../src/workflow/store.ts";
import { directoryFiles } from "../src/workflow/store-fs.ts";
import { fakeDeps } from "./helpers.ts";

const ORIGIN = "http://localhost";

const hello = `id: hello
name: Hello
trigger:
  type: message
  pattern: hello
steps:
  - id: reply
    type: slack.post
    text: "hi <@{{ trigger.user }}>"
`;

const send = (app: Hono, method: string, path: string, body: object, origin = ORIGIN) =>
  app.request(path, {
    method,
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify(body),
  });

const setup = async (readOnly = false) => {
  const dir = await mkdtemp(join(tmpdir(), "tasuki-ui-"));
  await writeFile(join(dir, "hello.yaml"), hello);
  const history = new RunHistory();
  const deps = fakeDeps();
  const app = createUiApp({
    store: new WorkflowStore(directoryFiles(dir)),
    history,
    run: createRunner(deps, history),
    jobs: () => [{ workflowId: "hello", nextRun: new Date("2026-12-20T00:00:00Z") }],
    slackConnected: () => false,
    allowedHosts: ["localhost:80"],
    readOnly,
  });
  return { dir, history, deps, app };
};

describe("Studio の API", () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    ctx = await setup();
  });

  it("画面の入口を返し、以前の URL は Studio の同じ場所へ送る", async () => {
    const shell = await (await ctx.app.request("/")).text();
    assert.match(shell, /<html lang="ja">/);
    assert.match(shell, /<script type="module" src="\/studio\/studio.js">/);
    const old = await ctx.app.request("/workflows/hello");
    assert.equal(old.status, 301);
    assert.equal(old.headers.get("location"), "/#/workflows/hello");
    assert.equal((await ctx.app.request("/new")).headers.get("location"), "/#/new");
    const encoded = await ctx.app.request("/runs/a%25b");
    assert.equal(encoded.headers.get("location"), "/#/runs/a%25b");
  });

  it("状態と一覧を返す（一覧には定義の本文を含めない）", async () => {
    const state = await (await ctx.app.request("/api/state")).json();
    assert.deepEqual(state, {
      slackConnected: false,
      readOnly: false,
      locale: "ja",
      testRunNote: null,
      jobs: [{ workflowId: "hello", nextRun: "2026-12-20T00:00:00.000Z" }],
    });
    const list = await (await ctx.app.request("/api/workflows")).json();
    assert.equal(list.length, 1);
    assert.equal(list[0].workflow.name, "Hello");
    assert.equal(list[0].source, undefined);
  });

  it("詳細は定義の本文を返し、無ければ 404", async () => {
    const entry = await (await ctx.app.request("/api/workflows/hello")).json();
    assert.equal(entry.source, hello);
    assert.equal((await ctx.app.request("/api/workflows/nothing")).status, 404);
  });

  it("保存するとファイルを書き換える", async () => {
    const updated = hello.replace("name: Hello", "name: Hello 2");
    const response = await send(ctx.app, "PUT", "/api/workflows/hello", { source: updated });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { id: "hello" });
    assert.equal(await readFile(join(ctx.dir, "hello.yaml"), "utf8"), updated);
  });

  it("不正な定義は保存せずにエラーを返す", async () => {
    const response = await send(ctx.app, "PUT", "/api/workflows/hello", { source: "id: hello\n" });
    assert.equal(response.status, 422);
    assert.ok((await response.json()).errors.length > 0);
    assert.equal(await readFile(join(ctx.dir, "hello.yaml"), "utf8"), hello);
  });

  it("source が文字列でなければ保存もテスト実行もしない", async () => {
    const saved = await send(ctx.app, "PUT", "/api/workflows/hello", { source: 123 });
    assert.equal(saved.status, 422);
    const created = await send(ctx.app, "POST", "/api/workflows", {});
    assert.equal(created.status, 422);
    const tested = await send(ctx.app, "POST", "/api/test", { source: ["x"] });
    assert.equal(tested.status, 422);
    assert.equal(await readFile(join(ctx.dir, "hello.yaml"), "utf8"), hello);
  });

  it("新規作成するとファイルができる", async () => {
    const created = hello.replaceAll("hello", "greet");
    const response = await send(ctx.app, "POST", "/api/workflows", { source: created });
    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), { id: "greet" });
    assert.equal(await readFile(join(ctx.dir, "greet.yaml"), "utf8"), created);
  });

  it("テスト実行は保存前の定義で動き、Slack には投稿しない", async () => {
    const response = await send(ctx.app, "POST", "/api/test", {
      id: "hello",
      source: hello.replace("hi <@", "draft <@"),
      payload: { user: "U9", channel: "C9", text: "hello" },
    });
    assert.equal(response.status, 200);
    const run = (await response.json()) as RunResult;
    assert.equal(run.mode, "test");
    assert.equal(run.steps[0]?.input?.text, "draft <@U9>");
    assert.equal((run.steps[0]?.output as { dryRun?: boolean } | undefined)?.dryRun, true);
    assert.deepEqual(ctx.deps.posted, []);
    assert.equal(await readFile(join(ctx.dir, "hello.yaml"), "utf8"), hello);
    const runs = await (await ctx.app.request("/api/runs?workflow=hello")).json();
    assert.equal(runs[0].id, run.id);
    assert.equal((await (await ctx.app.request(`/api/runs/${run.id}`)).json()).id, run.id);
    assert.equal((await ctx.app.request("/api/runs/none")).status, 404);
  });

  it("トリガー入力が null ならサンプル入力で、オブジェクトでなければエラー", async () => {
    await send(ctx.app, "POST", "/api/test", { id: "hello", source: hello, payload: null });
    assert.equal(ctx.history.list()[0]?.trigger.channel, "C0123456789");
    const bad = await send(ctx.app, "POST", "/api/test", { source: hello, payload: [1] });
    assert.equal(bad.status, 422);
  });

  it("JSON でない本文（他サイトのフォームなど）では書き換えない", async () => {
    const form = await ctx.app.request("/api/workflows/hello", {
      method: "PUT",
      headers: { "content-type": "text/plain", origin: ORIGIN },
      body: JSON.stringify({ source: hello.replace("Hello", "Hacked") }),
    });
    assert.equal(form.status, 422);
    const cross = await ctx.app.request("/api/workflows/hello", {
      method: "PUT",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: "https://evil.example",
      },
      body: "source=x",
    });
    assert.equal(cross.status, 403);
    assert.equal(await readFile(join(ctx.dir, "hello.yaml"), "utf8"), hello);
  });

  it("許可していない Host は拒否する（DNS リバインディング対策）", async () => {
    assert.equal((await ctx.app.request("http://evil.example/")).status, 403);
    const write = await ctx.app.request("http://evil.example/api/workflows/hello", {
      method: "PUT",
      headers: { "content-type": "application/json", origin: "http://evil.example" },
      body: JSON.stringify({ source: hello.replace("Hello", "Hacked") }),
    });
    assert.equal(write.status, 403);
    assert.equal(await readFile(join(ctx.dir, "hello.yaml"), "utf8"), hello);
  });
});

describe("読み取り専用の API", () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    ctx = await setup(true);
  });

  it("状態で読み取り専用を伝え、作成・保存を断る", async () => {
    assert.equal((await (await ctx.app.request("/api/state")).json()).readOnly, true);
    const created = await send(ctx.app, "POST", "/api/workflows", { source: hello });
    assert.equal(created.status, 403);
    const saved = await send(ctx.app, "PUT", "/api/workflows/hello", {
      source: hello.replace("hi ", "hey "),
    });
    assert.equal(saved.status, 403);
    assert.equal(await readFile(join(ctx.dir, "hello.yaml"), "utf8"), hello);
  });

  it("新しい定義のテスト実行は断り、無い定義は 404、壊れた定義は 422", async () => {
    assert.equal((await send(ctx.app, "POST", "/api/test", { source: hello })).status, 403);
    const missing = await send(ctx.app, "POST", "/api/test", { id: "nope", source: hello });
    assert.equal(missing.status, 404);
    await writeFile(join(ctx.dir, "other.yaml"), hello);
    const broken = await send(ctx.app, "POST", "/api/test", { id: "other", source: hello });
    assert.equal(broken.status, 422);
    assert.equal(ctx.deps.posted.length, 0);
  });

  it("テスト実行は送られた定義ではなく、保存されている定義で動かす", async () => {
    const response = await send(ctx.app, "POST", "/api/test", {
      id: "hello",
      source: hello.replace("hi ", "changed "),
      payload: { user: "U9", channel: "C1", text: "hello", ts: "1.0" },
    });
    assert.equal(response.status, 200);
    const run = (await response.json()) as RunResult;
    assert.equal(run.steps[0]?.input?.text, "hi <@U9>");
  });
});
