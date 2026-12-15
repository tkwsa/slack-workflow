import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { limitConcurrency } from "../src/llm/limit.ts";
import { evaluate } from "../src/workflow/condition.ts";
import {
  dryRunSleep,
  type LlmClient,
  type LlmRequest,
  runWorkflow,
} from "../src/workflow/engine.ts";
import type { Workflow } from "../src/workflow/schema.ts";
import { resolve } from "../src/workflow/template.ts";
import { fakeDeps, fakeLlm, parseSteps } from "./helpers.ts";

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
    const llm = (stopReason: string) => fakeLlm(stopReason, () => "要約");
    const answered = llm("end_turn");
    const deps = { ...fakeDeps(), llm: answered };
    const run = await runWorkflow(workflow, trigger, live, deps);
    assert.equal(run.status, "succeeded");
    assert.deepEqual(answered.requests[0], {
      model: "claude-opus-5-5",
      system: "短く答える",
      prompt: "要約して: hello",
      maxTokens: 4096,
      effort: "low",
      timeoutMs: 60_000,
      maxRetries: 1,
    });
    assert.equal(deps.posted[0]?.text, "要約");

    const refused = await runWorkflow(workflow, trigger, live, {
      ...fakeDeps(),
      llm: llm("refusal"),
    });
    assert.equal(refused.status, "failed");
    assert.match(refused.error?.message ?? "", /refusal/);

    // 途中で切れた返答は投稿しない
    const truncated = await runWorkflow(workflow, trigger, live, {
      ...fakeDeps(),
      llm: llm("max_tokens"),
    });
    assert.equal(truncated.status, "failed");
    assert.match(truncated.error?.message ?? "", /maxTokens で切れた/);
    assert.equal(truncated.steps[1]?.status, "skipped");

    const overflowed = await runWorkflow(workflow, trigger, live, {
      ...fakeDeps(),
      llm: llm("model_context_window_exceeded"),
    });
    assert.equal(overflowed.status, "failed");
    assert.match(overflowed.error?.message ?? "", /文脈長の上限/);
  });

  it("タイムアウトと再試行回数を定義で変えられる", async () => {
    const workflow = load(`  - id: ask
    type: llm
    prompt: x
    timeoutSeconds: 5
    maxRetries: 0
`);
    const llm = fakeLlm();
    await runWorkflow(workflow, trigger, live, { ...fakeDeps(), llm });
    const [request] = llm.requests;
    assert.equal(request?.timeoutMs, 5000);
    assert.equal(request?.maxRetries, 0);
    assert.ok(errorsOf("  - id: a\n    type: llm\n    prompt: x\n    maxRetries: 6\n").length > 0);
  });

  it("1 回の実行で llm を呼べる回数を超えたら失敗する（loop の中も数える）", async () => {
    const workflow = load(`  - id: each
    type: loop
    items: "{{ trigger.items }}"
    steps:
      - id: ask
        type: llm
        prompt: "{{ item }}"
`);
    const llm = fakeLlm();
    const deps = { ...fakeDeps(), llm, llmMaxCallsPerRun: 2 };
    const run = await runWorkflow(workflow, { items: ["a", "b", "c"] }, live, deps);
    assert.equal(run.status, "failed");
    assert.match(run.error?.message ?? "", /2 回まで/);
    assert.equal(llm.requests.length, 2);

    // 回数は実行ごとに数え直す
    const next = await runWorkflow(workflow, { items: ["a", "b"] }, live, deps);
    assert.equal(next.status, "succeeded");
  });

  it("同時に走る llm の呼び出しを上限までにする", async () => {
    let running = 0;
    let peak = 0;
    const releases: (() => void)[] = [];
    const inner = fakeLlm();
    const slow: LlmClient = {
      async complete(request) {
        running += 1;
        peak = Math.max(peak, running);
        await new Promise<void>((done) => releases.push(done));
        running -= 1;
        return inner.complete(request);
      },
    };
    const limited = limitConcurrency(slow, 2);
    const request: LlmRequest = {
      model: "m",
      prompt: "x",
      maxTokens: 1,
      timeoutMs: 1,
      maxRetries: 0,
    };
    const pending = [1, 2, 3, 4].map((n) => limited.complete({ ...request, prompt: String(n) }));
    const tick = (): Promise<void> => new Promise((done) => setImmediate(done));
    await tick();
    assert.equal(releases.length, 2);
    while (releases.length > 0) {
      releases.shift()?.();
      await tick();
    }
    const texts = (await Promise.all(pending)).map((response) => response.text);
    assert.deepEqual(texts, ["1", "2", "3", "4"]);
    assert.equal(peak, 2);
  });

  // 枠が漏れると次の呼び出しが永久に待つので、時間で打ち切る
  it("呼び出しが失敗しても同時実行の枠を返す", { timeout: 1000 }, async () => {
    const failing = limitConcurrency(
      {
        async complete() {
          throw new Error("boom");
        },
      },
      1,
    );
    const request: LlmRequest = {
      model: "m",
      prompt: "x",
      maxTokens: 1,
      timeoutMs: 1,
      maxRetries: 0,
    };
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await assert.rejects(failing.complete(request), /boom/);
    }
    assert.throws(() => limitConcurrency(fakeLlm(), 0), /1 以上/);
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
    const run = await runWorkflow(workflow, { items: ["a", "b"] }, live, {
      ...fakeDeps(),
      env: { WF_TOKEN: secret },
      llm: fakeLlm(),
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
