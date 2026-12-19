import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { toDiagnostics } from "../src/studio/diagnostics.ts";
import { draftReducer, initDraft } from "../src/studio/draft.ts";
import { buildGraph } from "../src/studio/graph-model.ts";
import { MESSAGES } from "../src/studio/messages.ts";
import { parseRoute, routeHref } from "../src/studio/route.ts";
import { runStatuses } from "../src/studio/run-status.ts";
import { yamlLines } from "../src/studio/yaml-lines.ts";
import type { RunResult, StepResult } from "../src/workflow/engine.ts";
import { parseWorkflow, type Workflow } from "../src/workflow/schema.ts";

const t = MESSAGES.ja;

const source = `id: flow
name: Flow
trigger:
  type: command
  command: /flow
steps:
  - id: fetch
    type: http
    method: GET
    url: https://example.com
  - id: each
    type: loop
    items: "{{ steps.fetch.body }}"
    steps:
      - id: say
        type: template
        text: "{{ item }}"
onError:
  - id: alert
    type: slack.post
    channel: C1
    text: failed
`;

const parse = (text: string): Workflow => {
  const parsed = parseWorkflow(text);
  assert.ok(parsed.ok, JSON.stringify(parsed));
  return parsed.workflow;
};

const step = (id: string, status: StepResult["status"], extra: Partial<StepResult> = {}) =>
  ({ id, type: "template", status, durationMs: 0, ...extra }) as StepResult;

describe("yamlLines", () => {
  it("トリガー・ステップ・loop の中・onError の行を返す", () => {
    const lines = yamlLines(source);
    assert.equal(lines.get("trigger"), 4);
    assert.equal(lines.get("steps.0"), 7);
    assert.equal(lines.get("steps.1"), 11);
    assert.equal(lines.get("steps.1.steps.0"), 15);
    assert.equal(lines.get("onError.0"), 19);
  });

  it("構文エラーがあっても読めたところまで返す", () => {
    const lines = yamlLines(`${source}  - : [\n`);
    assert.equal(lines.get("steps.0"), 7);
  });
});

describe("buildGraph", () => {
  it("トリガーから縦につなぎ、loop は中のステップを持つ入れ物、onError は右の列にする", () => {
    const graph = buildGraph(t, parse(source));
    const ids = graph.nodes.map((node) => node.id);
    assert.deepEqual(ids, [
      "trigger",
      "steps.0",
      "steps.1",
      "steps.1.steps.0",
      "onError",
      "onError.0",
    ]);
    const byId = new Map(graph.nodes.map((node) => [node.id, node]));
    assert.equal(byId.get("steps.1")?.kind, "group");
    assert.equal(byId.get("steps.1.steps.0")?.parent, "steps.1");
    assert.equal(byId.get("onError.0")?.parent, "onError");
    assert.ok((byId.get("onError")?.x ?? 0) > (byId.get("steps.0")?.x ?? 0));
    // 親は子を収める大きさにする
    const loop = byId.get("steps.1");
    const inner = byId.get("steps.1.steps.0");
    assert.ok(loop && inner && inner.y + inner.height <= loop.height);
    assert.deepEqual(
      graph.edges.map((edge) => edge.id),
      ["steps.0->steps.1", "trigger->steps.0"],
    );
    assert.equal(byId.get("trigger")?.title, "コマンド /flow");
  });
});

describe("runStatuses", () => {
  it("結果をノードの状態にし、loop の中はどこかで失敗していれば failed", () => {
    const run = {
      steps: [
        step("fetch", "succeeded"),
        step("each", "failed", {
          iterations: [
            { index: 0, item: 1, steps: [step("say", "succeeded")] },
            { index: 1, item: 2, steps: [step("say", "failed")] },
          ],
        }),
      ],
      onError: [step("alert", "succeeded")],
    } as RunResult;
    const statuses = runStatuses(parse(source), run);
    assert.equal(statuses.get("steps.0"), "succeeded");
    assert.equal(statuses.get("steps.1"), "failed");
    assert.equal(statuses.get("steps.1.steps.0"), "failed");
    assert.equal(statuses.get("onError.0"), "succeeded");
  });
});

describe("toDiagnostics", () => {
  it("検証エラーは path の一番近い行、構文エラーは文中の行に付ける", () => {
    const diagnostics = toDiagnostics(yamlLines(source), [
      "steps.1.steps.0.text: 文字列にする",
      "YAML の構文エラー: bad at line 3, column 1",
      "name が無い",
    ]);
    assert.deepEqual(
      diagnostics.map((item) => item.line),
      [15, 3, 1],
    );
  });
});

describe("draftReducer", () => {
  it("書きかけで読めないあいだも、最後に読めた定義を持つ", () => {
    const draft = initDraft(source);
    const broken = draftReducer(draft, { type: "edit", source: "id: [" });
    assert.equal(broken.parsed.ok, false);
    assert.equal(broken.lastValid?.id, "flow");
    assert.notEqual(broken.source, broken.saved);
    const saved = draftReducer(broken, { type: "saved", source: "id: [" });
    assert.equal(saved.saved, "id: [");
  });

  it("CRLF の定義は LF にそろえ、開いただけでは未保存にしない", () => {
    const draft = initDraft(source.replaceAll("\n", "\r\n"));
    assert.equal(draft.source, source);
    assert.equal(draft.saved, draft.source);
  });
});

describe("route", () => {
  it("ハッシュを場所にし、場所からハッシュを作る", () => {
    assert.deepEqual(parseRoute("#/workflows/hello"), { kind: "workflow", id: "hello" });
    assert.deepEqual(parseRoute("#/runs/r1"), { kind: "run", id: "r1" });
    assert.deepEqual(parseRoute("#/new"), { kind: "new" });
    assert.deepEqual(parseRoute(""), { kind: "home" });
    assert.deepEqual(parseRoute("#/workflows/"), { kind: "home" });
    assert.equal(routeHref({ kind: "workflow", id: "a b" }), "#/workflows/a%20b");
    // 壊れたパーセント表記でも落ちずに一覧へ
    assert.deepEqual(parseRoute("#/workflows/%"), { kind: "home" });
  });
});
