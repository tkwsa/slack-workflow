import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import type { Hono } from "hono";
import { createDemoApp } from "../src/demo/app.ts";
import { MESSAGES, type Messages } from "../src/studio/messages.ts";
import type { RunResult } from "../src/workflow/engine.ts";
import { WorkflowStore } from "../src/workflow/store.ts";
import { memoryFiles, readAllFiles } from "../src/workflow/store-files.ts";
import { directoryFiles } from "../src/workflow/store-fs.ts";

const WORKFLOWS = "src/demo/workflows";

const json = (method: string, body: object) => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

const japanese = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;

/** 文言の値をすべて集める（関数は代表的な引数で呼ぶ） */
const texts = (messages: Messages): string[] =>
  Object.entries(messages).flatMap(([key, value]) => {
    if (typeof value === "string") {
      return [value];
    }
    if (typeof value === "object") {
      return Object.values(value as Record<string, string>);
    }
    if (key === "skipCause") {
      return [
        messages.skipCause({ kind: "previous-failed" }),
        messages.skipCause({ kind: "stopped", by: "x" }),
        messages.skipCause({ kind: "condition-false" }),
      ];
    }
    return [(value as (...args: unknown[]) => string)("x", "y")];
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
    const state = await (await app.request("/api/state")).json();
    assert.equal(state.locale, "en");
    assert.doesNotMatch(state.testRunNote, japanese);
    // 文言の英訳漏れ（日本語の文字）を拾う
    for (const text of texts(MESSAGES.en)) {
      assert.doesNotMatch(text, japanese, text);
    }
  });

  it("テスト実行では外に出ず、作り物の HTTP と LLM で最後まで動く", async () => {
    const response = await app.request(
      "/api/test",
      json("POST", { id: "github-incidents", source: sources["github-incidents"], payload: null }),
    );
    assert.equal(response.status, 200);
    const run = (await response.json()) as RunResult;
    const body = JSON.stringify(run);
    assert.equal(run.status, "succeeded");
    assert.match(body, /Sample incident/);
    assert.match(body, /Simulated reply/);
    assert.match(body, /"dryRun":true/);
    // スキップの理由は画面が英語の文言に直せる形で返る
    assert.ok(run.steps.some((step) => step.skip?.kind === "condition-false"));
  });

  it("workflow ステップで同梱の別のワークフローを呼び、呼んだ先の結果も返る", async () => {
    const response = await app.request(
      "/api/test",
      json("POST", { id: "recent-incidents", source: sources["recent-incidents"], payload: null }),
    );
    const run = (await response.json()) as RunResult;
    const call = run.steps.find((step) => step.calls !== undefined);
    assert.equal(call?.calls?.length, 3);
    // 新しい順に並べ替えた名前が後続の投稿に渡る
    assert.match(JSON.stringify(run), /slow Pages builds.*delayed Actions runs/s);
  });

  it("編集はメモリにだけ残る（Origin の確認なしで保存できる）", async () => {
    const source = (sources.hello ?? "").replace("Hi ", "Hey ");
    const saved = await app.request("/api/workflows/hello", json("PUT", { source }));
    assert.equal(saved.status, 200);
    const entry = await (await app.request("/api/workflows/hello")).json();
    assert.match(entry.source, /Hey /);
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
