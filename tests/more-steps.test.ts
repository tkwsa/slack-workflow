import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_STEPS_PER_RUN, MAX_WORKFLOW_DEPTH, runWorkflow } from "../src/workflow/engine.ts";
import type { Workflow } from "../src/workflow/schema.ts";
import { errorsOf, fakeDeps, load } from "./helpers.ts";

const trigger = { user: "U1", channel: "C1", text: "hello", ts: "1700000000.000100" };
const live = { mode: "live", source: "slack" } as const;

/** id → 定義 から、workflow ステップが呼ぶ先を引く関数を作る */
const library =
  (...workflows: Workflow[]) =>
  async (id: string): Promise<Workflow | null> =>
    workflows.find((workflow) => workflow.id === id) ?? null;

const callee = (id: string, steps: string): Workflow => load(steps, id);

describe("fail", () => {
  it("メッセージを描画して実行を失敗にし、残りを飛ばす", async () => {
    const workflow = load(`  - id: stop
    type: fail
    message: "{{ trigger.user }} は使えない"
  - id: after
    type: template
    text: x
`);
    const run = await runWorkflow(workflow, trigger, live, fakeDeps());
    assert.equal(run.status, "failed");
    assert.deepEqual(run.error, { stepId: "stop", message: "U1 は使えない" });
    assert.equal(run.steps[1]?.status, "skipped");
  });

  it("if と組み合わせて、条件に当たったときだけ落とす", async () => {
    const workflow = load(`  - id: stop
    type: fail
    message: 落とす
    if:
      value: "{{ trigger.text }}"
      equals: bye
`);
    const run = await runWorkflow(workflow, trigger, live, fakeDeps());
    assert.equal(run.status, "succeeded");
    assert.equal(run.steps[0]?.status, "skipped");
  });
});

describe("list", () => {
  const items = [
    { id: 3, name: "c", score: 10 },
    { id: 1, name: "a", score: 30 },
    { id: 3, name: "c2", score: 20 },
    { id: 2, name: "b" },
  ];
  const listOf = async (options: string): Promise<unknown> => {
    const workflow = load(`  - id: data
    type: set
    values:
      items: ${JSON.stringify(items)}
  - id: list
    type: list
    items: "{{ steps.data.items }}"
${options}`);
    const run = await runWorkflow(workflow, trigger, live, fakeDeps());
    assert.equal(run.status, "succeeded", run.error?.message);
    return run.steps[1]?.output;
  };

  it("重複を除き、並べ替え、件数を絞り、値を取り出す（この順に当てる）", async () => {
    const output = await listOf(`    unique: id
    sort:
      by: id
    limit: 2
    pluck: name
`);
    assert.deepEqual(output, ["a", "b"]);
  });

  it("降順でも値の無い要素は後ろに回す", async () => {
    const output = await listOf(`    sort:
      by: score
      order: desc
    pluck: id
`);
    assert.deepEqual(output, [1, 3, 3, 2]);
  });

  it("unique: true は要素そのもので比べる", async () => {
    const workflow = load(`  - id: list
    type: list
    items: "{{ trigger.tags }}"
    unique: true
    sort: {}
`);
    const run = await runWorkflow(workflow, { tags: ["b", "a", "b"] }, live, fakeDeps());
    assert.deepEqual(run.steps[0]?.output, ["a", "b"]);
  });

  it("items が配列でなければ失敗する", async () => {
    const workflow = load(`  - id: list
    type: list
    items: "{{ trigger.text }}"
    limit: 1
`);
    const run = await runWorkflow(workflow, trigger, live, fakeDeps());
    assert.equal(run.error?.message, "items が配列にならない");
  });

  it("加工を 1 つも書かなければ弾く", () => {
    assert.deepEqual(
      errorsOf(`  - id: list
    type: list
    items: "{{ trigger.tags }}"
`),
      ["steps.0: unique / sort / limit / pluck のどれかを書く"],
    );
  });
});

describe("datetime", () => {
  const now = () => new Date("2026-12-15T23:30:00Z");

  it("今の日時をタイムゾーンの暦に直し、足し引きする", async () => {
    const workflow = load(`  - id: today
    type: datetime
    timezone: Asia/Tokyo
  - id: yesterday
    type: datetime
    value: "{{ steps.today.iso }}"
    add:
      days: -1
    timezone: Asia/Tokyo
`);
    const run = await runWorkflow(workflow, trigger, live, { ...fakeDeps(), now });
    assert.deepEqual(run.steps[0]?.output, {
      iso: "2026-12-15T23:30:00.000Z",
      unix: 1797377400,
      timezone: "Asia/Tokyo",
      date: "2026-12-16",
      time: "08:30",
      datetime: "2026-12-16 08:30",
      year: 2026,
      month: 12,
      day: 16,
      hour: 8,
      minute: 30,
      second: 0,
      weekday: "Wed",
    });
    const yesterday = run.steps[1]?.output as { date: string } | undefined;
    assert.equal(yesterday?.date, "2026-12-15");
  });

  it("UNIX 秒（Slack の ts）も読み、既定のタイムゾーンは UTC", async () => {
    const workflow = load(`  - id: at
    type: datetime
    value: "{{ trigger.ts }}"
`);
    const run = await runWorkflow(workflow, trigger, live, fakeDeps());
    const output = run.steps[0]?.output as { iso: string; timezone: string };
    assert.equal(output.iso, "2023-11-14T22:13:20.000Z");
    assert.equal(output.timezone, "UTC");
  });

  it("日時として読めない値は失敗にし、不正なタイムゾーンは弾く", async () => {
    const workflow = load(`  - id: at
    type: datetime
    value: "{{ trigger.text }}"
`);
    const run = await runWorkflow(workflow, trigger, live, fakeDeps());
    assert.equal(
      run.error?.message,
      "日時として読めない「hello」（Z や +09:00 付きの ISO 8601 か UNIX 秒にする）",
    );
    assert.deepEqual(
      errorsOf(`  - id: at
    type: datetime
    timezone: Mars/Base
`),
      ["steps.0.timezone: タイムゾーンが不正"],
    );
  });
});

describe("datetime の時差", () => {
  it("時差の無い日時はサーバーの時刻に依るので失敗にし、時差付きなら読む", async () => {
    const workflow = load(`  - id: at
    type: datetime
    value: "{{ trigger.at }}"
    timezone: Asia/Tokyo
`);
    const naive = await runWorkflow(workflow, { at: "2026-12-20T09:00" }, live, fakeDeps());
    assert.equal(naive.status, "failed");
    const offset = await runWorkflow(
      workflow,
      { at: "2026-12-20T09:00:00+09:00" },
      live,
      fakeDeps(),
    );
    assert.equal((offset.steps[0]?.output as { time?: string } | undefined)?.time, "09:00");
  });
});

describe("list の型が混ざった並べ替え", () => {
  it("数値を文字列より前に並べ、順序が一貫する", async () => {
    const workflow = load(`  - id: list
    type: list
    items: "{{ trigger.values }}"
    sort: {}
`);
    const run = await runWorkflow(workflow, { values: ["10a", 10, 9, "b"] }, live, fakeDeps());
    assert.deepEqual(run.steps[0]?.output, [9, 10, "10a", "b"]);
  });
});

describe("workflow", () => {
  it("input を trigger にして呼び、呼んだ先のステップの出力を後続で使う", async () => {
    const greet = callee(
      "greet",
      `  - id: text
    type: template
    text: "Hi {{ trigger.name }}"
`,
    );
    const workflow = load(`  - id: call
    type: workflow
    workflow: greet
    input:
      name: "{{ trigger.user }}"
  - id: post
    type: slack.post
    channel: C1
    text: "{{ steps.call.text.text }}"
`);
    const deps = { ...fakeDeps(), workflows: library(greet) };
    const run = await runWorkflow(workflow, trigger, live, deps);
    assert.equal(run.status, "succeeded", run.error?.message);
    assert.deepEqual(run.steps[0]?.output, { text: { text: "Hi U1" } });
    assert.equal(run.steps[0]?.calls?.[0]?.id, "text");
    assert.equal(deps.posted[0]?.text, "Hi U1");
  });

  it("呼んだ先が失敗したら、このステップも失敗にする", async () => {
    const broken = callee(
      "broken",
      `  - id: stop
    type: fail
    message: だめ
`,
    );
    const workflow = load(`  - id: call
    type: workflow
    workflow: broken
`);
    const run = await runWorkflow(workflow, trigger, live, {
      ...fakeDeps(),
      workflows: library(broken),
    });
    assert.equal(run.error?.message, "broken の stop: だめ");
    assert.equal(run.steps[0]?.calls?.[0]?.status, "failed");
  });

  it("無いワークフローや循環する呼び出しは失敗にする", async () => {
    const missing = await runWorkflow(
      load(`  - id: call
    type: workflow
    workflow: nowhere
`),
      trigger,
      live,
      { ...fakeDeps(), workflows: library() },
    );
    assert.equal(missing.error?.message, "ワークフロー「nowhere」が無いか、定義が正しくない");

    const ping = callee(
      "ping",
      `  - id: call
    type: workflow
    workflow: wf
`,
    );
    const self = load(`  - id: call
    type: workflow
    workflow: ping
`);
    const run = await runWorkflow(self, trigger, live, {
      ...fakeDeps(),
      workflows: library(ping, self),
    });
    assert.equal(run.error?.message, "ping の call: 呼び出しが循環している（wf → ping → wf）");
  });

  it(`ちょうど ${MAX_WORKFLOW_DEPTH} 段までは呼べる`, async () => {
    const chain = Array.from({ length: MAX_WORKFLOW_DEPTH - 1 }, (_, index) =>
      callee(
        `level-${index}`,
        `  - id: call
    type: workflow
    workflow: level-${index + 1}
`,
      ),
    );
    const last = callee(
      `level-${MAX_WORKFLOW_DEPTH - 1}`,
      `  - id: done
    type: template
    text: ok
`,
    );
    const workflow = load(`  - id: call
    type: workflow
    workflow: level-0
`);
    const run = await runWorkflow(workflow, trigger, live, {
      ...fakeDeps(),
      workflows: library(...chain, last),
    });
    assert.equal(run.status, "succeeded", run.error?.message);
  });

  it(`loop の中で呼んでも、1 回の実行のステップは ${MAX_STEPS_PER_RUN} 個まで`, async () => {
    const many = callee(
      "many",
      Array.from(
        { length: 10 },
        (_, index) => `  - id: t${index}
    type: template
    text: x
`,
      ).join(""),
    );
    const workflow = load(`  - id: each
    type: loop
    items: "{{ trigger.items }}"
    steps:
      - id: call
        type: workflow
        workflow: many
`);
    const items = Array.from({ length: 100 }, (_, index) => index);
    const run = await runWorkflow(workflow, { items }, live, {
      ...fakeDeps(),
      workflows: library(many),
    });
    assert.equal(run.status, "failed");
    assert.match(run.error?.message ?? "", /ステップは 1000 個まで/);
  });

  it(`呼べる深さは ${MAX_WORKFLOW_DEPTH} 段まで`, async () => {
    const chain = Array.from({ length: MAX_WORKFLOW_DEPTH + 1 }, (_, index) =>
      callee(
        `level-${index}`,
        `  - id: call
    type: workflow
    workflow: level-${index + 1}
`,
      ),
    );
    const last = callee(
      `level-${MAX_WORKFLOW_DEPTH + 1}`,
      `  - id: done
    type: template
    text: ok
`,
    );
    const workflow = load(`  - id: call
    type: workflow
    workflow: level-0
`);
    const run = await runWorkflow(workflow, trigger, live, {
      ...fakeDeps(),
      workflows: library(...chain, last),
    });
    assert.equal(run.status, "failed");
    assert.match(run.error?.message ?? "", /呼べる深さは 5 段まで/);
  });
});
