import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { parseWorkflow } from "../src/workflow/schema.ts";

const valid = `id: sample
name: サンプル
trigger:
  type: command
  command: /sample
steps:
  - id: fetch
    type: http
    url: https://example.com
  - id: post
    type: slack.post
    text: hi
`;

describe("parseWorkflow", () => {
  it("正しい定義を読み、既定値を埋める", () => {
    const result = parseWorkflow(valid);
    assert.ok(result.ok);
    const [fetchStep, postStep] = result.workflow.steps;
    assert.equal(fetchStep?.type === "http" && fetchStep.method, "GET");
    assert.equal(postStep?.type === "slack.post" && postStep.thread, false);
  });

  it("YAML の構文エラーを返す", () => {
    const result = parseWorkflow("id: [");
    assert.ok(!result.ok);
    assert.match(result.errors[0] ?? "", /YAML の構文エラー/);
  });

  it("ステップ id の重複を弾く", () => {
    const result = parseWorkflow(valid.replace("id: post", "id: fetch"));
    assert.ok(!result.ok);
    assert.ok(result.errors.some((error) => error.includes("重複")));
  });

  it("不正な正規表現と cron を弾く", () => {
    const badPattern = parseWorkflow(
      "id: a\nname: a\ntrigger:\n  type: message\n  pattern: '('\nsteps:\n  - id: s\n    type: template\n    text: x\n",
    );
    assert.ok(!badPattern.ok);
    assert.ok(badPattern.errors.some((error) => error.startsWith("trigger.pattern")));

    const badCron = parseWorkflow(
      "id: a\nname: a\ntrigger:\n  type: schedule\n  cron: 'not cron'\n  channel: C1\nsteps:\n  - id: s\n    type: template\n    text: x\n",
    );
    assert.ok(!badCron.ok);
    assert.ok(badCron.errors.some((error) => error.startsWith("trigger.cron")));

    const badZone = parseWorkflow(
      "id: a\nname: a\ntrigger:\n  type: schedule\n  cron: '0 9 * * *'\n  timezone: Asia/Tokio\n  channel: C1\nsteps:\n  - id: s\n    type: template\n    text: x\n",
    );
    assert.ok(!badZone.ok);
  });

  it("ファイル名に使えない id を弾く", () => {
    const result = parseWorkflow(valid.replace("id: sample", "id: ../etc"));
    assert.ok(!result.ok);
    assert.ok(result.errors.some((error) => error.startsWith("id:")));
  });

  it("同梱のサンプル定義はすべて正しい", async () => {
    const dir = join(import.meta.dirname, "..", "workflows");
    for (const file of await readdir(dir)) {
      const result = parseWorkflow(await readFile(join(dir, file), "utf8"));
      assert.ok(result.ok, `${file}: ${result.ok ? "" : result.errors.join(", ")}`);
      assert.equal(`${result.workflow.id}.yaml`, file);
    }
  });
});
