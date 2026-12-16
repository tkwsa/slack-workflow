import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, it } from "node:test";
import type { Hono } from "hono";
import { createUiApp } from "../src/ui/app.ts";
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

const post = (app: Hono, path: string, fields: Record<string, string>, origin = ORIGIN) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin },
    body: new URLSearchParams(fields).toString(),
  });

describe("UI", () => {
  let dir: string;
  let app: Hono;
  let history: RunHistory;
  let deps: ReturnType<typeof fakeDeps>;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "tasuki-ui-"));
    await writeFile(join(dir, "hello.yaml"), hello);
    history = new RunHistory();
    deps = fakeDeps();
    app = createUiApp({
      store: new WorkflowStore(directoryFiles(dir)),
      history,
      run: createRunner(deps, history),
      jobs: () => [],
      slackConnected: () => false,
      allowedHosts: ["localhost:80"],
    });
  });

  it("一覧にワークフローを出す", async () => {
    const response = await app.request("/");
    assert.equal(response.status, 200);
    const body = await response.text();
    assert.match(body, /href="\/workflows\/hello"/);
    assert.match(body, /メッセージ \/hello\//);
  });

  it("詳細に定義とステップの流れを出す", async () => {
    const body = await (await app.request("/workflows/hello")).text();
    assert.match(body, /<textarea name="source"/);
    assert.match(body, /class="node step"/);
  });

  it("条件と loop の中のステップを流れに出す", async () => {
    await writeFile(
      join(dir, "flow.yaml"),
      `id: flow
name: Flow
trigger:
  type: command
  command: /flow
steps:
  - id: each
    type: loop
    items: "{{ trigger.items }}"
    if:
      value: "{{ trigger.text }}"
      gte: 2
    steps:
      - id: only-open
        type: filter
        condition:
          value: "{{ item.state }}"
          exists: false
`,
    );
    const body = await (await app.request("/workflows/flow")).text();
    assert.match(body, /\{\{ trigger.text \}\} gte 2/);
    assert.match(body, /\{\{ item.state \}\} exists false/);
    assert.match(body, /only-open/);
  });

  it("無いワークフローは 404", async () => {
    assert.equal((await app.request("/workflows/nothing")).status, 404);
  });

  it("保存するとファイルを書き換えて詳細へ戻る", async () => {
    const updated = hello.replace("name: Hello", "name: Hello 2");
    const response = await post(app, "/workflows/hello", { source: updated, payload: "" });
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), "/workflows/hello?saved=1");
    assert.equal(await readFile(join(dir, "hello.yaml"), "utf8"), updated);
  });

  it("不正な定義は保存せずにエラーを出す", async () => {
    const response = await post(app, "/workflows/hello", { source: "id: hello\n", payload: "" });
    assert.equal(response.status, 422);
    assert.match(await response.text(), /class="errors"/);
    assert.equal(await readFile(join(dir, "hello.yaml"), "utf8"), hello);
  });

  it("テスト実行は保存前の定義で動き、Slack には投稿しない", async () => {
    const draft = hello.replace("hi <@", "draft <@");
    const response = await post(app, "/workflows/hello/test", {
      source: draft,
      payload: JSON.stringify({ user: "U9", channel: "C9", text: "hello" }),
    });
    assert.equal(response.status, 200);
    const body = await response.text();
    assert.match(body, /テスト結果/);
    assert.match(body, /draft &lt;@U9&gt;/);
    assert.deepEqual(deps.posted, []);
    assert.equal(await readFile(join(dir, "hello.yaml"), "utf8"), hello);
    assert.equal(history.list("hello")[0]?.mode, "test");
  });

  it("トリガー入力が空ならサンプル入力で動かす", async () => {
    await post(app, "/workflows/hello/test", { source: hello, payload: "" });
    assert.equal(history.list()[0]?.trigger.channel, "C0123456789");
  });

  it("トリガー入力が JSON オブジェクトでなければエラー", async () => {
    const response = await post(app, "/workflows/hello/test", { source: hello, payload: "[1]" });
    assert.equal(response.status, 422);
  });

  it("新規作成するとファイルができる", async () => {
    const created = hello.replaceAll("hello", "greet");
    const response = await post(app, "/new", { source: created, payload: "" });
    assert.equal(response.status, 303);
    assert.equal(await readFile(join(dir, "greet.yaml"), "utf8"), created);
  });

  it("他サイトからのフォーム送信は拒否する", async () => {
    const response = await post(
      app,
      "/workflows/hello",
      { source: hello, payload: "" },
      "https://evil.example",
    );
    assert.equal(response.status, 403);
  });

  it("許可していない Host は拒否する（DNS リバインディング対策）", async () => {
    const response = await app.request("http://evil.example/");
    assert.equal(response.status, 403);
    const write = await app.request("http://evil.example/workflows/hello", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: "http://evil.example",
      },
      body: new URLSearchParams({ source: hello, payload: "" }).toString(),
    });
    assert.equal(write.status, 403);
    assert.equal(await readFile(join(dir, "hello.yaml"), "utf8"), hello);
  });

  it("実行結果のページを出す", async () => {
    await post(app, "/workflows/hello/test", { source: hello, payload: "" });
    const run = history.list()[0];
    assert.ok(run);
    const response = await app.request(`/runs/${run.id}`);
    assert.equal(response.status, 200);
    const body = await response.text();
    assert.match(body, /&quot;dryRun&quot;: true|"dryRun": true/);
    // 既定は日本語の画面
    assert.match(body, /<html lang="ja">/);
    assert.match(body, /<a href="\/workflows\/hello">Hello<\/a> の実行/);
  });

  it("見つからないときは日本語の 404 を出す", async () => {
    const response = await app.request("/runs/none");
    assert.equal(response.status, 404);
    assert.match(await response.text(), /見つからない。<a href="\/">一覧へ戻る<\/a>/);
  });

  it("ワークフロー名は見出しでもエスケープする", async () => {
    const source = hello.replace("name: Hello", 'name: "<script>x</script>"');
    await post(app, "/workflows/hello/test", { source, payload: "" });
    const run = history.list()[0];
    assert.ok(run);
    const body = await (await app.request(`/runs/${run.id}`)).text();
    assert.doesNotMatch(body, /<script>x/);
    assert.match(body, /&lt;script&gt;x/);
  });
});

describe("読み取り専用の UI", () => {
  let dir: string;
  let app: Hono;
  let deps: ReturnType<typeof fakeDeps>;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "tasuki-ui-ro-"));
    await writeFile(join(dir, "hello.yaml"), hello);
    const history = new RunHistory();
    deps = fakeDeps();
    app = createUiApp({
      store: new WorkflowStore(directoryFiles(dir)),
      history,
      run: createRunner(deps, history),
      jobs: () => [],
      slackConnected: () => false,
      allowedHosts: ["localhost:80"],
      readOnly: true,
    });
  });

  it("作成・保存の操作を出さず、経路も断る", async () => {
    const index = await (await app.request("/")).text();
    assert.doesNotMatch(index, /href="\/new"/);
    const page = await (await app.request("/workflows/hello")).text();
    assert.match(page, /<textarea name="source" rows="24" spellcheck="false" readonly>/);
    assert.doesNotMatch(page, /保存<\/button>/);

    assert.equal((await app.request("/new")).status, 403);
    assert.equal((await post(app, "/new", { source: hello, payload: "" })).status, 403);
    const saved = await post(app, "/workflows/hello", {
      source: hello.replace("hi ", "hey "),
      payload: "",
    });
    assert.equal(saved.status, 403);
    assert.equal(await readFile(join(dir, "hello.yaml"), "utf8"), hello);
  });

  it("新しい定義のテスト実行は断り、無い定義のテスト実行は 404 にする", async () => {
    assert.equal((await post(app, "/new/test", { source: hello, payload: "" })).status, 403);
    assert.equal(
      (await post(app, "/workflows/nope/test", { source: hello, payload: "" })).status,
      404,
    );
    assert.equal(deps.posted.length, 0);
  });

  it("保存されている定義が壊れていれば、テスト実行せずにエラーを出す", async () => {
    await writeFile(join(dir, "other.yaml"), hello);
    const response = await post(app, "/workflows/other/test", { source: hello, payload: "" });
    assert.equal(response.status, 422);
    assert.doesNotMatch(await response.text(), /テスト結果/);
  });

  it("テスト実行の説明は、保存されている定義で動かすことを言う", async () => {
    const page = await (await app.request("/workflows/hello")).text();
    assert.match(page, /保存されている定義で動かす/);
    assert.doesNotMatch(page, /保存前の定義/);
  });

  it("テスト実行は送られた定義ではなく、保存されている定義で動かす", async () => {
    const response = await post(app, "/workflows/hello/test", {
      source: hello.replace("hi ", "changed "),
      payload: JSON.stringify({ user: "U9", channel: "C1", text: "hello", ts: "1.0" }),
    });
    assert.equal(response.status, 200);
    const body = await response.text();
    assert.match(body, /hi &lt;@U9&gt;/);
    assert.doesNotMatch(body, /changed &lt;@U9&gt;/);
  });
});
