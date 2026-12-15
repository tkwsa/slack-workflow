import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import type { Hono } from "hono";
import { createDemoApp } from "../src/demo/app.ts";
import { memoryFiles, WorkflowStore } from "../src/workflow/store.ts";

const WORKFLOWS = "workflows";

/** ビルドと同じく、同梱のワークフローを id → YAML で読む */
const bundledWorkflows = async (): Promise<Record<string, string>> => {
  const files = (await readdir(WORKFLOWS)).filter((file) => file.endsWith(".yaml"));
  return Object.fromEntries(
    await Promise.all(
      files.map(async (file) => [file.slice(0, -5), await readFile(join(WORKFLOWS, file), "utf8")]),
    ),
  );
};

const form = (fields: Record<string, string>) => ({
  method: "POST",
  body: new URLSearchParams(fields),
});

describe("デモ", () => {
  let app: Hono;
  let stop: () => void;
  let sources: Record<string, string>;

  before(async () => {
    sources = await bundledWorkflows();
    ({ app, stop } = await createDemoApp(sources));
  });
  after(() => stop());

  it("同梱のワークフローがどれも正しく読める", async () => {
    const store = new WorkflowStore(memoryFiles(sources));
    const entries = await store.list();
    assert.ok(entries.length > 0);
    for (const entry of entries) assert.equal(entry.ok, true, `${entry.id} が読めない`);
  });

  it("テスト実行では外に出ず、作り物の HTTP と LLM で最後まで動く", async () => {
    const response = await app.request(
      "/workflows/github-incidents/test",
      form({ source: sources["github-incidents"] ?? "", payload: "" }),
    );
    assert.equal(response.status, 200);
    const body = await response.text();
    assert.match(body, /Sample incident/);
    assert.match(body, /デモの返答/);
    assert.match(body, /&quot;dryRun&quot;: true/);
  });

  it("編集はメモリにだけ残る（Origin の確認なしで保存できる）", async () => {
    const source = (sources.hello ?? "").replace("こんにちは", "やっほー");
    const saved = await app.request("/workflows/hello", form({ source, payload: "" }));
    assert.equal(saved.status, 303);
    const page = await (await app.request("/workflows/hello")).text();
    assert.match(page, /やっほー/);
    assert.doesNotMatch(await readFile(join(WORKFLOWS, "hello.yaml"), "utf8"), /やっほー/);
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
