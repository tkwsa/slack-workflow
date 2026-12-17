import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import type { Hono } from "hono";
import { createDemoApp } from "../src/demo/app.ts";
import { WorkflowStore } from "../src/workflow/store.ts";
import { memoryFiles, readAllFiles } from "../src/workflow/store-files.ts";
import { directoryFiles } from "../src/workflow/store-fs.ts";

const WORKFLOWS = "src/demo/workflows";

const form = (fields: Record<string, string>) => ({
  method: "POST",
  body: new URLSearchParams(fields),
});

describe("デモ", () => {
  let app: Hono;
  let stop: () => void;
  let sources: Record<string, string>;

  before(async () => {
    // ビルドと同じ読み方で、同梱のワークフローを埋め込む
    sources = await readAllFiles(directoryFiles(WORKFLOWS));
    ({ app, stop } = await createDemoApp(sources));
  });
  after(() => stop());

  it("同梱のワークフローがどれも正しく読める", async () => {
    const store = new WorkflowStore(memoryFiles(sources));
    const entries = await store.list();
    assert.ok(entries.length > 0);
    for (const entry of entries) {
      assert.equal(entry.ok, true, `${entry.id} が読めない`);
    }
  });

  it("画面は英語で出る", async () => {
    // 文言の英訳漏れ（日本語の文字）を拾う
    const japanese = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
    for (const path of ["/", "/new", "/workflows/github-incidents", "/runs/none"]) {
      const body = await (await app.request(path)).text();
      assert.match(body, /<html lang="en">/, path);
      assert.doesNotMatch(body, japanese, path);
    }
  });

  it("テスト実行では外に出ず、作り物の HTTP と LLM で最後まで動く", async () => {
    const response = await app.request(
      "/workflows/github-incidents/test",
      form({ source: sources["github-incidents"] ?? "", payload: "" }),
    );
    assert.equal(response.status, 200);
    const body = await response.text();
    assert.match(body, /Sample incident/);
    assert.match(body, /Simulated reply/);
    // スキップの理由も英語で出る
    assert.match(body, /The if condition is false/);
    assert.doesNotMatch(body, /[\p{Script=Hiragana}\p{Script=Katakana}]/u);
    assert.match(body, /Test result/);
    assert.match(body, /&quot;dryRun&quot;: true/);
  });

  it("workflow ステップで同梱の別のワークフローを呼び、呼んだ先の結果も画面に出る", async () => {
    const response = await app.request(
      "/workflows/recent-incidents/test",
      form({ source: sources["recent-incidents"] ?? "", payload: "" }),
    );
    const body = await response.text();
    assert.match(body, /Results of the called workflow \(3 steps\)/);
    // 新しい順に並べ替えた名前が後続の投稿に渡る
    assert.match(body, /slow Pages builds.*delayed Actions runs/s);
    assert.doesNotMatch(body, /[\p{Script=Hiragana}\p{Script=Katakana}]/u);
  });

  it("編集はメモリにだけ残る（Origin の確認なしで保存できる）", async () => {
    const source = (sources.hello ?? "").replace("Hi ", "Hey ");
    const saved = await app.request("/workflows/hello", form({ source, payload: "" }));
    assert.equal(saved.status, 303);
    const page = await (await app.request("/workflows/hello")).text();
    assert.match(page, /Hey &lt;@/);
    assert.doesNotMatch(await readFile(join(WORKFLOWS, "hello.yaml"), "utf8"), /Hey /);
  });
});

describe("memoryFiles", () => {
  it("同じ id は作れず、無い id は上書きできない", async () => {
    const files = memoryFiles({ a: "x" });
    assert.equal(await files.create("a", "y"), false);
    assert.equal(await files.update("b", "y"), false);
    assert.equal(await files.update("a", "y"), true);
    assert.equal(await files.read("a"), "y");
  });
});
