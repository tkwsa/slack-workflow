import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluate } from "../src/workflow/condition.ts";
import {
  dryRunSleep,
  type LlmClient,
  type LlmRequest,
  runWorkflow,
} from "../src/workflow/engine.ts";
import type { Workflow } from "../src/workflow/schema.ts";
import { resolve } from "../src/workflow/template.ts";
import { fakeDeps, parseSteps } from "./helpers.ts";

const load = (steps: string): Workflow => {
  const result = parseSteps(steps);
  if (!result.ok) throw new Error(result.errors.join(", "));
  return result.workflow;
};

const errorsOf = (steps: string): string[] => {
  const result = parseSteps(steps);
  return result.ok ? [] : result.errors;
};

const trigger = { user: "U1", channel: "C1", text: "hello", ts: "1.0" };
const live = { mode: "live", source: "slack" } as const;

describe("evaluate", () => {
  const context = { trigger: { text: "deploy prod", count: "3", empty: "" } };
  const text = "{{ trigger.text }}";
  const count = "{{ trigger.count }}";

  it("演算子ごとに比べる", () => {
    assert.equal(
      evaluate({ value: text, operator: "equals", operand: "deploy prod" }, context),
      true,
    );
    assert.equal(evaluate({ value: text, operator: "notEquals", operand: "x" }, context), true);
    assert.equal(evaluate({ value: text, operator: "contains", operand: "prod" }, context), true);
    assert.equal(evaluate({ value: text, operator: "matches", operand: "^deploy" }, context), true);
    assert.equal(evaluate({ value: count, operator: "gt", operand: 2 }, context), true);
    assert.equal(evaluate({ value: count, operator: "lte", operand: 2 }, context), false);
    assert.equal(
      evaluate({ value: "{{ trigger.empty }}", operator: "exists", operand: false }, context),
      true,
    );
    assert.equal(
      evaluate({ value: "{{ trigger.missing }}", operator: "exists", operand: true }, context),
      false,
    );
  });

  it("all / any でまとめられる", () => {
    const yes = { value: count, operator: "equals", operand: "3" } as const;
    const no = { value: count, operator: "equals", operand: "4" } as const;
    assert.equal(evaluate({ all: [yes, no] }, context), false);
    assert.equal(evaluate({ any: [yes, no] }, context), true);
  });

  it("数値にならない値を大小で比べたら失敗する", () => {
    assert.throws(() => evaluate({ value: text, operator: "gt", operand: 1 }, context), /数値/);
  });
});

describe("resolve", () => {
  it("`{{ path }}` だけの文字列は元の型のまま取り出す", () => {
    const context = { steps: { fetch: { body: { items: [1, 2], name: "a" } } } };
    assert.deepEqual(
      resolve(
        { items: "{{ steps.fetch.body.items }}", label: "name={{ steps.fetch.body.name }}", n: 1 },
        context,
      ),
      { items: [1, 2], label: "name=a", n: 1 },
    );
    assert.equal(resolve("{{ steps.none }}", context), null);
  });
});

describe("スキーマ", () => {
  it("条件は { value, operator, operand } に揃えて読む", () => {
    const workflow = load(`  - id: f
    type: filter
    condition:
      value: x
      gte: 2
`);
    const step = workflow.steps[0];
    assert.equal(step?.type, "filter");
    if (step?.type === "filter") {
      assert.deepEqual(step.condition, { value: "x", operator: "gte", operand: 2 });
    }
  });

  it("比べ方が無い・2 つある条件は弾く", () => {
    assert.ok(
      errorsOf(`  - id: f
    type: filter
    condition:
      value: x
`).length > 0,
    );
    assert.ok(
      errorsOf(`  - id: f
    type: filter
    condition:
      value: x
      equals: x
      contains: x
`).length > 0,
    );
  });

  it("loop の中も含めて id の重複を弾く", () => {
    const errors = errorsOf(`  - id: a
    type: template
    text: x
  - id: each
    type: loop
    items: "{{ steps.a }}"
    steps:
      - id: a
        type: template
        text: y
`);
    assert.ok(errors.some((error) => error.includes("重複")));
  });

  it("loop の入れ子は書けない", () => {
    assert.ok(
      errorsOf(`  - id: outer
    type: loop
    items: "{{ trigger.items }}"
    steps:
      - id: inner
        type: loop
        items: "{{ item }}"
        steps:
          - id: t
            type: template
            text: x
`).length > 0,
    );
  });
});

describe("新しいステップ", () => {
  it("if が偽のステップだけ飛ばし、後続は続ける", async () => {
    const workflow = load(`  - id: skipped
    type: template
    text: never
    if:
      value: "{{ trigger.text }}"
      equals: bye
  - id: after
    type: template
    text: "after {{ steps.skipped.text }}"
`);
    const run = await runWorkflow(workflow, trigger, live, fakeDeps());
    assert.equal(run.status, "succeeded");
    assert.equal(run.steps[0]?.status, "skipped");
    assert.equal(run.steps[0]?.reason, "if の条件を満たさない");
    assert.deepEqual(run.steps[1]?.output, { text: "after " });
  });

  it("filter が偽なら残りを飛ばし、失敗にはしない", async () => {
    const workflow = load(`  - id: only-deploy
    type: filter
    condition:
      value: "{{ trigger.text }}"
      contains: deploy
  - id: post
    type: slack.post
    text: x
`);
    const deps = fakeDeps();
    const run = await runWorkflow(workflow, trigger, live, deps);
    assert.equal(run.status, "succeeded");
    assert.equal(run.stoppedBy, "only-deploy");
    assert.equal(run.steps[1]?.status, "skipped");
    assert.equal(deps.posted.length, 0);
  });

  it("set で値を取り出して組み立てる", async () => {
    const workflow = load(`  - id: fetch
    type: http
    url: https://example.com
  - id: pick
    type: set
    values:
      first: "{{ steps.fetch.body.items.0 }}"
      count: "{{ steps.fetch.body.total }}"
      label: "合計 {{ steps.fetch.body.total }} 件"
`);
    const deps = fakeDeps(() => Response.json({ items: [{ id: 1 }], total: 5 }));
    const run = await runWorkflow(workflow, trigger, live, deps);
    assert.deepEqual(run.steps[1]?.output, { first: { id: 1 }, count: 5, label: "合計 5 件" });
  });

  it("loop は要素ごとに中のステップを動かし、filter で落ちた要素は出力から外す", async () => {
    const workflow = load(`  - id: fetch
    type: http
    url: https://example.com
  - id: each
    type: loop
    items: "{{ steps.fetch.body.items }}"
    steps:
      - id: open-only
        type: filter
        condition:
          value: "{{ item.state }}"
          equals: open
      - id: line
        type: template
        text: "{{ index }}: {{ item.title }} ({{ steps.fetch.status }})"
  - id: post
    type: slack.post
    text: "{{ steps.each }}"
`);
    const deps = fakeDeps(() =>
      Response.json({
        items: [
          { title: "a", state: "open" },
          { title: "b", state: "closed" },
          { title: "c", state: "open" },
        ],
      }),
    );
    const run = await runWorkflow(workflow, trigger, live, deps);
    assert.equal(run.status, "succeeded");
    const loop = run.steps[1];
    assert.equal(loop?.iterations?.length, 3);
    assert.deepEqual(loop?.output, [
      { "open-only": { passed: true }, line: { text: "0: a (200)" } },
      { "open-only": { passed: true }, line: { text: "2: c (200)" } },
    ]);
    assert.equal(loop?.iterations?.[1]?.steps[1]?.status, "skipped");
  });

  it("loop の中で失敗したら loop ごと失敗にする", async () => {
    const workflow = load(`  - id: each
    type: loop
    items: "{{ trigger.items }}"
    steps:
      - id: call
        type: http
        url: "https://example.com/{{ item }}"
  - id: after
    type: template
    text: x
`);
    const deps = fakeDeps((request) =>
      request.url.endsWith("/b") ? new Response("ng", { status: 500 }) : Response.json({}),
    );
    const run = await runWorkflow(workflow, { items: ["a", "b", "c"] }, live, deps);
    assert.equal(run.status, "failed");
    assert.match(run.error?.message ?? "", /1 件目の call: HTTP 500/);
    assert.equal(run.steps[0]?.iterations?.length, 2);
    assert.equal(run.steps[1]?.status, "skipped");
    assert.equal(deps.requests.length, 2);
  });

  it("items が配列でなければ失敗する", async () => {
    const workflow = load(`  - id: each
    type: loop
    items: "{{ trigger.text }}"
    steps:
      - id: t
        type: template
        text: x
`);
    const run = await runWorkflow(workflow, trigger, live, fakeDeps());
    assert.equal(run.status, "failed");
    assert.match(run.error?.message ?? "", /配列/);
  });

  it("wait は deps の sleep で待ち、dry-run なら待たない", async () => {
    const workflow = load(`  - id: pause
    type: wait
    seconds: 2
`);
    const waited: number[] = [];
    const sleep = async (ms: number) => {
      waited.push(ms);
      return {};
    };
    const run = await runWorkflow(workflow, trigger, live, { ...fakeDeps(), sleep });
    assert.deepEqual(waited, [2000]);
    assert.deepEqual(run.steps[0]?.output, { waitedSeconds: 2 });

    const test = await runWorkflow(workflow, trigger, live, { ...fakeDeps(), sleep: dryRunSleep });
    assert.deepEqual(test.steps[0]?.output, { waitedSeconds: 0, dryRun: true });
  });

  it("llm の返答を後続で使い、断られたら失敗にする", async () => {
    const workflow = load(`  - id: ask
    type: llm
    system: 短く答える
    prompt: "要約して: {{ trigger.text }}"
    effort: low
  - id: post
    type: slack.post
    text: "{{ steps.ask.text }}"
`);
    const requests: LlmRequest[] = [];
    const llm = (stopReason: string): LlmClient => ({
      async complete(request) {
        requests.push(request);
        return {
          text: "要約",
          model: request.model,
          stopReason,
          usage: { inputTokens: 10, outputTokens: 2 },
        };
      },
    });
    const deps = { ...fakeDeps(), llm: llm("end_turn") };
    const run = await runWorkflow(workflow, trigger, live, deps);
    assert.equal(run.status, "succeeded");
    assert.deepEqual(requests[0], {
      model: "claude-opus-5-5",
      system: "短く答える",
      prompt: "要約して: hello",
      maxTokens: 4096,
      effort: "low",
    });
    assert.equal(deps.posted[0]?.text, "要約");

    const refused = await runWorkflow(workflow, trigger, live, {
      ...fakeDeps(),
      llm: llm("refusal"),
    });
    assert.equal(refused.status, "failed");
    assert.match(refused.error?.message ?? "", /refusal/);
  });

  it("set / loop / llm の結果にも env の値を残さない", async () => {
    const workflow = load(`  - id: pick
    type: set
    values:
      token: "{{ env.WF_TOKEN }}"
      all: "{{ steps }}"
  - id: each
    type: loop
    items: "{{ trigger.items }}"
    steps:
      - id: echo
        type: template
        text: "{{ item }} {{ env.WF_TOKEN }}"
  - id: ask
    type: llm
    prompt: "token={{ env.WF_TOKEN }}"
`);
    const secret = "secret-value";
    const llm: LlmClient = {
      async complete(request) {
        return {
          text: request.prompt,
          model: request.model,
          stopReason: "end_turn",
          usage: { inputTokens: 1, outputTokens: 1 },
        };
      },
    };
    const run = await runWorkflow(workflow, { items: ["a", "b"] }, live, {
      ...fakeDeps(),
      env: { WF_TOKEN: secret },
      llm,
    });
    assert.equal(run.status, "succeeded");
    assert.equal(JSON.stringify(run).includes(secret), false);
  });

  it("llm が未設定なら失敗する", async () => {
    const workflow = load(`  - id: ask
    type: llm
    prompt: x
`);
    const run = await runWorkflow(workflow, trigger, live, fakeDeps());
    assert.equal(run.status, "failed");
    assert.match(run.error?.message ?? "", /LLM が未設定/);
  });
});
