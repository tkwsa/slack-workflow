import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runWorkflow } from "../src/workflow/engine.ts";
import { parseWorkflow, type Workflow } from "../src/workflow/schema.ts";
import { fakeDeps } from "./helpers.ts";

const live = { mode: "live", source: "slack" } as const;

const workflowWith = (steps: string, onError: string): Workflow => {
  const result = parseWorkflow(`id: wf
name: wf
trigger:
  type: command
  command: /wf
steps:
${steps}onError:
${onError}`);
  if (!result.ok) throw new Error(result.errors.join(", "));
  return result.workflow;
};

const notify = `  - id: notify
    type: slack.post
    channel: C-alert
    text: "{{ error.stepId }} で失敗: {{ error.message }}（{{ steps.first.text }}）"
`;

describe("onError", () => {
  it("失敗したときだけ動き、失敗したステップと理由、それまでの出力を引ける", async () => {
    const workflow = workflowWith(
      `  - id: first
    type: template
    text: ok
  - id: broken
    type: fail
    message: だめ
`,
      notify,
    );
    const deps = fakeDeps();
    const run = await runWorkflow(workflow, {}, live, deps);
    assert.equal(run.status, "failed");
    assert.deepEqual(
      deps.posted.map(({ channel, text }) => ({ channel, text })),
      [{ channel: "C-alert", text: "broken で失敗: だめ（ok）" }],
    );
    assert.equal(run.onError?.[0]?.status, "succeeded");
  });

  it("成功したら動かさない", async () => {
    const workflow = workflowWith(
      `  - id: first
    type: template
    text: ok
`,
      notify,
    );
    const deps = fakeDeps();
    const run = await runWorkflow(workflow, {}, live, deps);
    assert.equal(run.status, "succeeded");
    assert.equal(run.onError, undefined);
    assert.deepEqual(deps.posted, []);
  });

  it("onError が失敗しても、実行の結果は元の失敗のまま", async () => {
    const workflow = workflowWith(
      `  - id: first
    type: fail
    message: 元の失敗
`,
      `  - id: also
    type: fail
    message: 通知も失敗
`,
    );
    const run = await runWorkflow(workflow, {}, live, fakeDeps());
    assert.deepEqual(run.error, { stepId: "first", message: "元の失敗" });
    assert.equal(run.onError?.[0]?.status, "failed");
  });

  it("steps と onError でステップ id を重複させない", () => {
    const result = parseWorkflow(`id: wf
name: wf
trigger:
  type: command
  command: /wf
steps:
  - id: same
    type: template
    text: x
onError:
  - id: same
    type: template
    text: y
`);
    assert.equal(result.ok, false);
    assert.deepEqual(result.ok ? [] : result.errors, [
      "onError.0.id: ステップ id「same」が重複している",
    ]);
  });
});
