import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dryRunSlack, runWorkflow } from "../src/workflow/engine.ts";
import { parseWorkflow, type Workflow } from "../src/workflow/schema.ts";
import { fakeDeps } from "./helpers.ts";

const load = (source: string): Workflow => {
  const result = parseWorkflow(source);
  if (!result.ok) throw new Error(result.errors.join(", "));
  return result.workflow;
};

const workflow = load(`id: status
name: status
trigger:
  type: command
  command: /status
steps:
  - id: fetch
    type: http
    url: "https://example.com/status?user={{ trigger.user }}"
  - id: compose
    type: template
    text: "state={{ steps.fetch.body.state }}"
  - id: post
    type: slack.post
    text: "{{ steps.compose.text }}"
`);

const trigger = { user: "U1", channel: "C1", text: "", ts: "1.0" };

describe("runWorkflow", () => {
  it("ステップの出力を後続のテンプレートで使える", async () => {
    const deps = fakeDeps(() => Response.json({ state: "green" }));
    const run = await runWorkflow(workflow, trigger, { mode: "live", source: "slack" }, deps);

    assert.equal(run.status, "succeeded");
    assert.equal(deps.requests[0]?.url, "https://example.com/status?user=U1");
    assert.deepEqual(deps.posted, [{ channel: "C1", text: "state=green", threadTs: undefined }]);
    assert.deepEqual(
      run.steps.map((step) => step.status),
      ["succeeded", "succeeded", "succeeded"],
    );
  });

  it("dry-run の Slack では投稿せず、投稿内容を入力に残す", async () => {
    const deps = { ...fakeDeps(() => Response.json({ state: "green" })), slack: dryRunSlack };
    const run = await runWorkflow(workflow, trigger, { mode: "test", source: "ui" }, deps);

    assert.equal(run.status, "succeeded");
    assert.deepEqual(run.steps[2]?.input, { channel: "C1", text: "state=green" });
    assert.deepEqual(run.steps[2]?.output, { channel: "C1", ts: "", dryRun: true });
  });

  it("失敗したステップ以降は skipped になる", async () => {
    const deps = fakeDeps(() => new Response("down", { status: 503 }));
    const run = await runWorkflow(workflow, trigger, { mode: "live", source: "slack" }, deps);

    assert.equal(run.status, "failed");
    assert.deepEqual(
      run.steps.map((step) => step.status),
      ["failed", "skipped", "skipped"],
    );
    assert.equal(run.steps[0]?.error, "HTTP 503");
    assert.deepEqual(run.error, { stepId: "fetch", message: "HTTP 503" });
    assert.deepEqual(run.steps[0]?.output, { status: 503, ok: false, body: "down" });
    assert.deepEqual(deps.posted, []);
  });

  it("Slack 未設定で本番実行すると slack.post が失敗する", async () => {
    const deps = { ...fakeDeps(), slack: null };
    const run = await runWorkflow(workflow, trigger, { mode: "live", source: "slack" }, deps);

    assert.equal(run.steps[2]?.status, "failed");
    assert.match(run.steps[2]?.error ?? "", /Slack が未設定/);
  });

  it("thread: true ならトリガーのスレッドに返信する", async () => {
    const threaded = load(`id: t
name: t
trigger:
  type: message
  pattern: hi
steps:
  - id: reply
    type: slack.post
    text: hey
    thread: true
`);
    const deps = fakeDeps();
    await runWorkflow(threaded, trigger, { mode: "live", source: "slack" }, deps);
    assert.deepEqual(deps.posted, [{ channel: "C1", text: "hey", threadTs: "1.0" }]);
  });

  it("env の値を使えて、実行結果には伏せ字で残す", async () => {
    const withSecret = load(`id: secret
name: secret
trigger:
  type: command
  command: /secret
steps:
  - id: call
    type: http
    url: "https://example.com/?token={{ env.WF_TOKEN }}"
    headers:
      authorization: "Bearer {{ env.WF_TOKEN }}"
`);
    const deps = { ...fakeDeps(), env: { WF_TOKEN: "s3cr3t-value" } };
    const run = await runWorkflow(withSecret, trigger, { mode: "test", source: "ui" }, deps);

    assert.equal(deps.requests[0]?.url, "https://example.com/?token=s3cr3t-value");
    assert.deepEqual(run.steps[0]?.input, {
      method: "GET",
      url: "https://example.com/?token=***",
      headers: { authorization: "Bearer ***" },
    });
  });

  it("template の出力・エスケープ後の値・エラーも伏せ字にする", async () => {
    const chained = load(`id: chained
name: chained
trigger:
  type: command
  command: /chained
steps:
  - id: auth
    type: template
    text: "Bearer {{ env.WF_TOKEN }}"
  - id: call
    type: http
    url: "https://example.com/?t={{ env.WF_TOKEN | url }}"
    headers:
      authorization: "{{ steps.auth.text }}"
`);
    const deps = {
      ...fakeDeps(() => new Response("bad", { status: 401 })),
      env: { WF_TOKEN: "a b&c/d" },
    };
    const run = await runWorkflow(chained, trigger, { mode: "test", source: "ui" }, deps);

    assert.deepEqual(run.steps[0]?.output, { text: "Bearer ***" });
    assert.deepEqual(run.steps[1]?.input, {
      method: "GET",
      url: "https://example.com/?t=***",
      headers: { authorization: "Bearer ***" },
    });
    assert.equal(deps.requests[0]?.url, "https://example.com/?t=a%20b%26c%2Fd");
    assert.ok(!JSON.stringify(run).includes("a b&c/d"));
  });

  it("投稿先が決まらなければ失敗する", async () => {
    const run = await runWorkflow(
      workflow,
      { user: "U1" },
      { mode: "test", source: "ui" },
      {
        ...fakeDeps(() => Response.json({ state: "green" })),
      },
    );
    assert.equal(run.steps[2]?.status, "failed");
    assert.match(run.steps[2]?.error ?? "", /チャンネル/);
  });
});
