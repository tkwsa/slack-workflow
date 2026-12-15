import { html } from "hono/html";
import type { ScheduledJob } from "../scheduler.ts";
import type { RunResult, StepResult } from "../workflow/engine.ts";
import type { Comparison, Condition, Step, Trigger, Workflow } from "../workflow/schema.ts";
import type { WorkflowEntry } from "../workflow/store.ts";

type Html = ReturnType<typeof html>;

const STYLE = `
:root { color-scheme: light dark; --border: #8884; --muted: #8889; --ok: #2a9d5c; --ng: #d1453b; --skip: #999; }
* { box-sizing: border-box; }
body { font-family: system-ui, sans-serif; margin: 0 auto; max-width: 1100px; padding: 1.5rem; line-height: 1.5; }
a { color: inherit; }
header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid var(--border); margin-bottom: 1.5rem; }
header h1 { font-size: 1.2rem; margin: 0 0 .5rem; }
h2 { font-size: 1.05rem; margin-top: 2rem; }
table { border-collapse: collapse; width: 100%; }
th, td { text-align: left; padding: .4rem .6rem; border-bottom: 1px solid var(--border); vertical-align: top; }
th { font-weight: 600; font-size: .85rem; color: var(--muted); }
code, pre, textarea { font-family: ui-monospace, monospace; font-size: .85rem; }
pre { margin: 0; white-space: pre-wrap; word-break: break-all; }
textarea { width: 100%; padding: .6rem; border: 1px solid var(--border); border-radius: 6px; background: transparent; color: inherit; }
button { font: inherit; padding: .4rem 1rem; border-radius: 6px; border: 1px solid var(--border); background: transparent; color: inherit; cursor: pointer; }
button.primary { background: #3b6fd8; border-color: #3b6fd8; color: #fff; }
.muted { color: var(--muted); font-size: .85rem; }
.badge { display: inline-block; padding: 0 .45rem; border-radius: 999px; border: 1px solid var(--border); font-size: .75rem; }
.succeeded { color: var(--ok); } .failed { color: var(--ng); } .skipped { color: var(--skip); }
.flow { display: flex; flex-wrap: wrap; align-items: stretch; gap: .5rem; }
.flow .node { border: 1px solid var(--border); border-radius: 8px; padding: .5rem .75rem; min-width: 10rem; max-width: 20rem; }
.flow .node.trigger { border-style: dashed; }
.flow .arrow { align-self: center; color: var(--muted); }
.flow .node dl { margin: .25rem 0 0; font-size: .8rem; }
.flow .node dt { color: var(--muted); }
.flow .node dd { margin: 0 0 .2rem; word-break: break-all; }
.flow .node .flow { margin-top: .4rem; }
.flow .node .node { min-width: 8rem; }
.iteration { margin: .4rem 0 0 .5rem; padding-left: .5rem; border-left: 2px solid var(--border); }
.grid { display: grid; grid-template-columns: 2fr 1fr; gap: 1rem; }
.notice { padding: .5rem .75rem; border-radius: 6px; border: 1px solid var(--ok); }
.errors { padding: .5rem .75rem; border-radius: 6px; border: 1px solid var(--ng); }
.errors ul { margin: 0; padding-left: 1.2rem; }
.actions { display: flex; gap: .5rem; margin-top: .75rem; }
details summary { cursor: pointer; }
`;

const layout = (title: string, body: Html, slackConnected: boolean): Html => html`<!doctype html>
  <html lang="ja">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>${title} - tasuki</title>
      <style>
        ${STYLE}
      </style>
    </head>
    <body>
      <header>
        <h1><a href="/">tasuki</a></h1>
        <span class="muted">Slack: ${slackConnected ? "接続中" : "未接続（画面とテスト実行のみ）"}</span>
      </header>
      ${body}
    </body>
  </html>`;

export const describeTrigger = (trigger: Trigger): string => {
  switch (trigger.type) {
    case "command":
      return `コマンド ${trigger.command}`;
    case "message":
      return `メッセージ /${trigger.pattern}/`;
    case "mention":
      return trigger.pattern === undefined ? "メンション" : `メンション /${trigger.pattern}/`;
    case "schedule":
      return `定期実行 ${trigger.cron}${trigger.timezone === undefined ? "" : ` (${trigger.timezone})`}`;
  }
};

const describeComparison = (comparison: Comparison): string => {
  const { value, ...operators } = comparison;
  const [operator, operand] =
    Object.entries(operators).find(([, item]) => item !== undefined) ?? [];
  return `${value} ${operator ?? ""} ${String(operand ?? "")}`.trim();
};

const describeCondition = (condition: Condition): string => {
  if ("all" in condition) return condition.all.map(describeComparison).join(" かつ ");
  if ("any" in condition) return condition.any.map(describeComparison).join(" または ");
  return describeComparison(condition);
};

type Field = [string, string];

const typeFields = (step: Step): Field[] => {
  switch (step.type) {
    case "template":
      return [["text", step.text]];
    case "http":
      return [
        ["request", `${step.method} ${step.url}`],
        ...(step.body === undefined ? [] : [["body", step.body] as Field]),
      ];
    case "slack.post":
      return [
        ["channel", step.channel ?? "（トリガーのチャンネル）"],
        ["text", step.text],
        ...(step.thread ? [["thread", "トリガーのスレッドに返信"] as Field] : []),
      ];
    case "set":
      return [["values", formatJson(step.values)]];
    case "filter":
      return [["通す条件", describeCondition(step.condition)]];
    case "wait":
      return [["seconds", String(step.seconds)]];
    case "llm":
      return [
        ["model", step.model],
        ...(step.system === undefined ? [] : [["system", step.system] as Field]),
        ["prompt", step.prompt],
      ];
    case "loop":
      return [["items", step.items]];
  }
};

const stepFields = (step: Step): Field[] => [
  ...(step.if === undefined ? [] : [["if", describeCondition(step.if)] as Field]),
  ...typeFields(step),
];

const triggerFields = (trigger: Trigger): Field[] =>
  trigger.type === "schedule" ? [["channel", trigger.channel]] : [];

const node = (
  label: string,
  title: string,
  fields: Field[],
  kind: string,
  children: Html | string = "",
): Html =>
  html`<div class="node ${kind}">
    <span class="badge">${label}</span> <strong>${title}</strong>
    <dl>
      ${fields.map(([key, value]) => html`<dt>${key}</dt><dd><code>${value}</code></dd>`)}
    </dl>
    ${children}
  </div>`;

const stepNode = (step: Step): Html =>
  node(
    step.type,
    step.id,
    stepFields(step),
    "step",
    step.type === "loop"
      ? html`<div class="flow">
          ${step.steps.map(
            (inner, index) =>
              html`${index === 0 ? "" : html`<span class="arrow">→</span>`}${stepNode(inner)}`,
          )}
        </div>`
      : "",
  );

/** トリガーからステップまでを左から右へ並べる */
const flow = (workflow: Workflow): Html => html`<div class="flow">
  ${node("trigger", describeTrigger(workflow.trigger), triggerFields(workflow.trigger), "trigger")}
  ${workflow.steps.map((step) => html`<span class="arrow">→</span>${stepNode(step)}`)}
</div>`;

export const formatJson = (value: unknown): string => JSON.stringify(value, null, 2);

const formatTime = (time: string | Date): string =>
  new Date(time).toLocaleString("ja-JP", { hour12: false });

const stepRow = (step: StepResult): Html => html`<tr>
  <td><strong>${step.id}</strong><br /><span class="badge">${step.type}</span></td>
  <td class="${step.status}">
    ${step.status}${step.reason === undefined ? "" : html`<br /><span class="muted">${step.reason}</span>`}
  </td>
  <td>${step.durationMs} ms</td>
  <td>
    ${step.error === undefined ? "" : html`<p class="failed">${step.error}</p>`}
    ${
      step.iterations === undefined
        ? ""
        : html`<details><summary>要素ごとの結果（${step.iterations.length} 件）</summary>
            ${step.iterations.map(
              (iteration) => html`<div class="iteration">
                <span class="muted">${iteration.index} 件目</span> <code>${formatJson(iteration.item)}</code>
                <table><tbody>${iteration.steps.map(stepRow)}</tbody></table>
              </div>`,
            )}
          </details>`
    }
    ${step.input === undefined ? "" : html`<details><summary>input</summary><pre>${formatJson(step.input)}</pre></details>`}
    ${step.output === undefined ? "" : html`<details open><summary>output</summary><pre>${formatJson(step.output)}</pre></details>`}
  </td>
</tr>`;

const runDetail = (run: RunResult): Html => html`
  <p>
    <span class="${run.status}">${run.status}</span>
    <span class="badge">${run.mode === "test" ? "テスト（Slack へは投稿しない）" : "本番"}</span>
    <span class="badge">${run.source}</span>
    <span class="muted">${formatTime(run.startedAt)}</span>
    ${run.stoppedBy === undefined ? "" : html`<span class="badge">${run.stoppedBy} で止まった</span>`}
  </p>
  <details><summary>トリガー入力</summary><pre>${formatJson(run.trigger)}</pre></details>
  <table>
    <thead><tr><th>ステップ</th><th>状態</th><th>時間</th><th>入出力</th></tr></thead>
    <tbody>${run.steps.map(stepRow)}</tbody>
  </table>`;

const runList = (runs: RunResult[]): Html =>
  runs.length === 0
    ? html`<p class="muted">まだ実行していない</p>`
    : html`<table>
        <thead><tr><th>時刻</th><th>ワークフロー</th><th>種別</th><th>状態</th></tr></thead>
        <tbody>
          ${runs.map(
            (run) => html`<tr>
              <td><a href="/runs/${run.id}">${formatTime(run.startedAt)}</a></td>
              <td><a href="/workflows/${run.workflowId}">${run.workflowName}</a></td>
              <td>${run.mode} / ${run.source}</td>
              <td class="${run.status}">${run.status}</td>
            </tr>`,
          )}
        </tbody>
      </table>`;

export const indexPage = (props: {
  entries: WorkflowEntry[];
  runs: RunResult[];
  jobs: ScheduledJob[];
  slackConnected: boolean;
}): Html => {
  const nextRun = (id: string): string => {
    const job = props.jobs.find((item) => item.workflowId === id);
    return job?.nextRun ? `次回 ${formatTime(job.nextRun)}` : "";
  };
  return layout(
    "ワークフロー",
    html`
      <div class="actions"><a href="/new"><button class="primary">新しいワークフロー</button></a></div>
      <h2>ワークフロー</h2>
      <table>
        <thead><tr><th>id</th><th>名前</th><th>トリガー</th><th>ステップ</th></tr></thead>
        <tbody>
          ${props.entries.map((entry) =>
            entry.ok
              ? html`<tr>
                  <td><a href="/workflows/${entry.id}">${entry.id}</a></td>
                  <td>${entry.workflow.name}</td>
                  <td>${describeTrigger(entry.workflow.trigger)} <span class="muted">${nextRun(entry.id)}</span></td>
                  <td>${entry.workflow.steps.map((step) => step.type).join(" → ")}</td>
                </tr>`
              : html`<tr>
                  <td><a href="/workflows/${entry.id}">${entry.id}</a></td>
                  <td colspan="3" class="failed">定義エラー: ${entry.errors.join(" / ")}</td>
                </tr>`,
          )}
        </tbody>
      </table>
      <h2>直近の実行</h2>
      ${runList(props.runs)}`,
    props.slackConnected,
  );
};

export type EditorState = {
  source: string;
  payload: string;
  errors?: string[];
  notice?: string;
  testRun?: RunResult;
};

/** id が null なら新規作成画面 */
export const editorPage = (props: {
  id: string | null;
  workflow: Workflow | null;
  state: EditorState;
  runs: RunResult[];
  slackConnected: boolean;
}): Html => {
  const { id, workflow, state } = props;
  const base = id === null ? "/new" : `/workflows/${id}`;
  const title = workflow?.name ?? id ?? "新しいワークフロー";
  return layout(
    title,
    html`
      <h2>${title}</h2>
      ${workflow?.description === undefined ? "" : html`<p class="muted">${workflow.description}</p>`}
      ${state.notice === undefined ? "" : html`<p class="notice">${state.notice}</p>`}
      ${
        state.errors === undefined
          ? ""
          : html`<div class="errors"><ul>${state.errors.map((error) => html`<li>${error}</li>`)}</ul></div>`
      }
      ${workflow === null ? "" : flow(workflow)}
      <form method="post" action="${base}">
        <div class="grid">
          <div>
            <h2>定義（YAML）</h2>
            <textarea name="source" rows="24" spellcheck="false">${state.source}</textarea>
          </div>
          <div>
            <h2>テスト用のトリガー入力（JSON）</h2>
            <textarea name="payload" rows="12" spellcheck="false">${state.payload}</textarea>
            <p class="muted">
              テスト実行は保存前の定義で動かす。slack.post は投稿せず、投稿内容だけを表示する。wait は待たない。http と llm は実際にリクエストする。
            </p>
          </div>
        </div>
        <div class="actions">
          <button class="primary" type="submit">${id === null ? "作成" : "保存"}</button>
          <button type="submit" formaction="${base}/test">テスト実行</button>
        </div>
      </form>
      ${state.testRun === undefined ? "" : html`<h2>テスト結果</h2>${runDetail(state.testRun)}`}
      ${id === null ? "" : html`<h2>直近の実行</h2>${runList(props.runs)}`}`,
    props.slackConnected,
  );
};

export const runPage = (run: RunResult, slackConnected: boolean): Html =>
  layout(
    `実行 ${run.workflowName}`,
    html`<h2><a href="/workflows/${run.workflowId}">${run.workflowName}</a> の実行</h2>
      ${runDetail(run)}`,
    slackConnected,
  );

export const notFoundPage = (slackConnected: boolean): Html =>
  layout("見つからない", html`<p>見つからない。<a href="/">一覧へ戻る</a></p>`, slackConnected);
