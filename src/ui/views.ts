import { html } from "hono/html";
import type { ScheduledJob } from "../scheduler.ts";
import type { RunResult, StepResult } from "../workflow/engine.ts";
import type { Comparison, Condition, Step, Trigger, Workflow } from "../workflow/schema.ts";
import type { WorkflowEntry } from "../workflow/store.ts";
import type { Html, Messages } from "./messages.ts";
import { THEME_CSS } from "./theme.ts";

// 色は wanoiro のテーマのトークン（theme.ts）で塗る
const STYLE = `
${THEME_CSS}
* { box-sizing: border-box; }
body { font-family: system-ui, sans-serif; margin: 0 auto; max-width: 1100px; padding: 1.5rem; line-height: 1.5; }
a { color: inherit; }
header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid var(--wanoiro-border); margin-bottom: 1.5rem; }
header h1 { font-size: 1.2rem; margin: 0 0 .5rem; }
h2 { font-size: 1.05rem; margin-top: 2rem; }
table { border-collapse: collapse; width: 100%; }
th, td { text-align: left; padding: .4rem .6rem; border-bottom: 1px solid var(--wanoiro-border); vertical-align: top; }
th { font-weight: 600; font-size: .85rem; color: var(--wanoiro-muted); }
code, pre, textarea { font-family: ui-monospace, monospace; font-size: .85rem; }
pre { margin: 0; white-space: pre-wrap; word-break: break-all; }
textarea { width: 100%; padding: .6rem; border: 1px solid var(--wanoiro-border); border-radius: 6px; background: transparent; color: inherit; }
button { font: inherit; padding: .4rem 1rem; border-radius: 6px; border: 1px solid var(--wanoiro-border); background: transparent; color: inherit; cursor: pointer; }
button.primary { background: var(--wanoiro-accent); border-color: var(--wanoiro-accent); color: var(--wanoiro-on-accent); }
.muted { color: var(--wanoiro-muted); font-size: .85rem; }
.badge { display: inline-block; padding: 0 .45rem; border-radius: 999px; border: 1px solid var(--wanoiro-border); font-size: .75rem; }
.succeeded { color: var(--wanoiro-success); } .failed { color: var(--wanoiro-error); } .skipped { color: var(--wanoiro-muted); }
.flow { display: flex; flex-wrap: wrap; align-items: stretch; gap: .5rem; }
.flow .node { border: 1px solid var(--wanoiro-border); border-radius: 8px; padding: .5rem .75rem; min-width: 10rem; max-width: 20rem; }
.flow .node.trigger { border-style: dashed; }
.flow .arrow { align-self: center; color: var(--wanoiro-muted); }
.flow .node dl { margin: .25rem 0 0; font-size: .8rem; }
.flow .node dt { color: var(--wanoiro-muted); }
.flow .node dd { margin: 0 0 .2rem; word-break: break-all; }
.flow .node .flow { margin-top: .4rem; }
.flow .node .node { min-width: 8rem; }
.iteration { margin: .4rem 0 0 .5rem; padding-left: .5rem; border-left: 2px solid var(--wanoiro-border); }
.grid { display: grid; grid-template-columns: 2fr 1fr; gap: 1rem; }
.notice { padding: .5rem .75rem; border-radius: 6px; border: 1px solid var(--wanoiro-success); }
.errors { padding: .5rem .75rem; border-radius: 6px; border: 1px solid var(--wanoiro-error); }
.errors ul { margin: 0; padding-left: 1.2rem; }
.actions { display: flex; gap: .5rem; margin-top: .75rem; }
details summary { cursor: pointer; }
`;

type Field = [string, string];

export function formatJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

/** 値があるときだけ項目にする */
function opt(key: string, value: string | undefined): Field[] {
  return value === undefined ? [] : [[key, value]];
}

export type EditorState = {
  source: string;
  payload: string;
  errors?: string[];
  notice?: string;
  testRun?: RunResult;
};

/** 画面を描く関数。文言は messages で切り替える */
/** readOnly なら、作成・保存の操作を出さず、定義は読むだけにする */
export function createViews(t: Messages, { readOnly = false }: { readOnly?: boolean } = {}) {
  function layout(title: string, body: Html, slackConnected: boolean): Html {
    return html`<!doctype html>
    <html lang="${t.lang}">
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
          <span class="muted">${t.slackStatus(slackConnected)}</span>
        </header>
        ${body}
      </body>
    </html>`;
  }

  function describeTrigger(trigger: Trigger): string {
    switch (trigger.type) {
      case "command":
        return t.command(trigger.command);
      case "message":
        return t.message(trigger.pattern);
      case "mention":
        return t.mention(trigger.pattern);
      case "schedule":
        return t.schedule(trigger.cron, trigger.timezone);
    }
  }

  function describeComparison({ value, operator, operand }: Comparison): string {
    return `${value} ${operator} ${String(operand)}`;
  }

  function describeCondition(condition: Condition): string {
    if ("all" in condition) {
      return condition.all.map(describeComparison).join(t.and);
    }
    if ("any" in condition) {
      return condition.any.map(describeComparison).join(t.or);
    }
    return describeComparison(condition);
  }

  function typeFields(step: Step): Field[] {
    switch (step.type) {
      case "template":
        return [["text", step.text]];
      case "http":
        return [
          ["request", `${step.method} ${step.url}`],
          ...opt("body", step.body),
          ...opt("sendInTest", step.sendInTest ? "true" : undefined),
        ];
      case "slack.post":
        return [
          ["channel", step.channel ?? t.triggerChannel],
          ["text", step.text],
          ...opt("thread", step.thread ? t.replyInThread : undefined),
        ];
      case "set":
        return [["values", formatJson(step.values)]];
      case "filter":
        return [[t.filterCondition, describeCondition(step.condition)]];
      case "fail":
        return [["message", step.message]];
      case "list":
        return [
          ["items", step.items],
          ...opt("unique", step.unique === true ? t.listItem : step.unique),
          ...opt(
            "sort",
            step.sort === undefined
              ? undefined
              : `${step.sort.by ?? t.listItem} ${step.sort.order}`,
          ),
          ...opt("limit", step.limit?.toString()),
          ...opt("pluck", step.pluck),
        ];
      case "workflow":
        return [
          ["workflow", step.workflow],
          ...opt(
            "input",
            Object.keys(step.input).length === 0 ? undefined : formatJson(step.input),
          ),
        ];
      case "datetime":
        return [
          ["value", step.value ?? t.now],
          ...opt("add", step.add === undefined ? undefined : formatJson(step.add)),
          ["timezone", step.timezone],
        ];
      case "wait":
        return [["seconds", String(step.seconds)]];
      case "llm":
        return [["model", step.model], ...opt("system", step.system), ["prompt", step.prompt]];
      case "loop":
        return [["items", step.items]];
    }
  }

  function stepFields(step: Step): Field[] {
    return [
      ...opt("if", step.if === undefined ? undefined : describeCondition(step.if)),
      ...typeFields(step),
    ];
  }

  function triggerFields(trigger: Trigger): Field[] {
    switch (trigger.type) {
      case "schedule":
        return [["channel", trigger.channel]];
      case "message":
      case "mention":
        return opt("bots", trigger.bots ? "true" : undefined);
      case "command":
        return [];
    }
  }

  function node(
    label: string,
    title: string,
    fields: Field[],
    kind: string,
    children: Html | string = "",
  ): Html {
    return html`<div class="node ${kind}">
      <span class="badge">${label}</span> <strong>${title}</strong>
      <dl>
        ${fields.map(function ([key, value]) {
          return html`<dt>${key}</dt><dd><code>${value}</code></dd>`;
        })}
      </dl>
      ${children}
    </div>`;
  }

  function stepNode(step: Step): Html {
    return node(
      step.type,
      step.id,
      stepFields(step),
      "step",
      step.type === "loop"
        ? html`<div class="flow">
            ${step.steps.map(function (inner, index) {
              return html`${index === 0 ? "" : html`<span class="arrow">→</span>`}${stepNode(inner)}`;
            })}
          </div>`
        : "",
    );
  }

  /** トリガーからステップまでを左から右へ並べる。onError は下の段に並べる */
  function flow(workflow: Workflow): Html {
    return html`<div class="flow">
      ${node("trigger", describeTrigger(workflow.trigger), triggerFields(workflow.trigger), "trigger")}
      ${workflow.steps.map(function (step) {
        return html`<span class="arrow">→</span>${stepNode(step)}`;
      })}
    </div>
    ${
      workflow.onError === undefined
        ? ""
        : html`<h3 class="muted">${t.onError}</h3>
          <div class="flow">
            ${workflow.onError.map(function (step, index) {
              return html`${index === 0 ? "" : html`<span class="arrow">→</span>`}${stepNode(step)}`;
            })}
          </div>`
    }`;
  }

  function formatTime(time: string | Date): string {
    return new Date(time).toLocaleString(t.dateLocale, { hour12: false });
  }

  function skipText(step: StepResult): string | undefined {
    return step.skip === undefined ? step.reason : t.skipCause(step.skip);
  }

  function stepRow(step: StepResult): Html {
    return html`<tr>
    <td><strong>${step.id}</strong><br /><span class="badge">${step.type}</span></td>
    <td class="${step.status}">
      ${step.status}${skipText(step) === undefined ? "" : html`<br /><span class="muted">${skipText(step)}</span>`}
    </td>
    <td>${step.durationMs} ms</td>
    <td>
      ${step.error === undefined ? "" : html`<p class="failed">${step.error}</p>`}
      ${
        step.iterations === undefined
          ? ""
          : html`<details><summary>${t.iterations(step.iterations.length)}</summary>
              ${step.iterations.map(function (iteration) {
                return html`<div class="iteration">
                  <span class="muted">${t.iterationIndex(iteration.index)}</span> <code>${formatJson(iteration.item)}</code>
                  <table><tbody>${iteration.steps.map(stepRow)}</tbody></table>
                </div>`;
              })}
            </details>`
      }
      ${
        step.calls === undefined
          ? ""
          : html`<details><summary>${t.calls(step.calls.length)}</summary>
              <div class="iteration"><table><tbody>${step.calls.map(stepRow)}</tbody></table></div>
            </details>`
      }
      ${step.input === undefined ? "" : html`<details><summary>input</summary><pre>${formatJson(step.input)}</pre></details>`}
      ${step.output === undefined ? "" : html`<details open><summary>output</summary><pre>${formatJson(step.output)}</pre></details>`}
    </td>
  </tr>`;
  }

  function runDetail(run: RunResult): Html {
    return html`
    <p>
      <span class="${run.status}">${run.status}</span>
      <span class="badge">${t.runMode(run.mode)}</span>
      <span class="badge">${run.source}</span>
      <span class="muted">${formatTime(run.startedAt)}</span>
      ${run.stoppedBy === undefined ? "" : html`<span class="badge">${t.stoppedBy(run.stoppedBy)}</span>`}
    </p>
    <details><summary>${t.triggerInput}</summary><pre>${formatJson(run.trigger)}</pre></details>
    <table>
      <thead><tr>${t.stepHeaders.map(function (header) {
        return html`<th>${header}</th>`;
      })}</tr></thead>
      <tbody>${run.steps.map(stepRow)}</tbody>
    </table>
    ${
      run.onError === undefined
        ? ""
        : html`<h3>${t.onError}</h3>
          <table>
            <thead><tr>${t.stepHeaders.map(function (header) {
              return html`<th>${header}</th>`;
            })}</tr></thead>
            <tbody>${run.onError.map(stepRow)}</tbody>
          </table>`
    }`;
  }

  function runList(runs: RunResult[]): Html {
    return runs.length === 0
      ? html`<p class="muted">${t.noRuns}</p>`
      : html`<table>
          <thead><tr>${t.runHeaders.map(function (header) {
            return html`<th>${header}</th>`;
          })}</tr></thead>
          <tbody>
            ${runs.map(function (run) {
              return html`<tr>
                <td><a href="/runs/${run.id}">${formatTime(run.startedAt)}</a></td>
                <td><a href="/workflows/${run.workflowId}">${run.workflowName}</a></td>
                <td>${run.mode} / ${run.source}</td>
                <td class="${run.status}">${run.status}</td>
              </tr>`;
            })}
          </tbody>
        </table>`;
  }

  function indexPage(props: {
    entries: WorkflowEntry[];
    runs: RunResult[];
    jobs: ScheduledJob[];
    slackConnected: boolean;
  }): Html {
    function nextRun(id: string): string {
      const job = props.jobs.find(function (item) {
        return item.workflowId === id;
      });
      return job?.nextRun ? t.nextRun(formatTime(job.nextRun)) : "";
    }
    return layout(
      t.workflows,
      html`
        ${readOnly ? "" : html`<div class="actions"><a href="/new"><button class="primary">${t.newWorkflow}</button></a></div>`}
        <h2>${t.workflows}</h2>
        <table>
          <thead><tr>${t.workflowHeaders.map(function (header) {
            return html`<th>${header}</th>`;
          })}</tr></thead>
          <tbody>
            ${props.entries.map(function (entry) {
              return entry.ok
                ? html`<tr>
                    <td><a href="/workflows/${entry.id}">${entry.id}</a></td>
                    <td>${entry.workflow.name}</td>
                    <td>${describeTrigger(entry.workflow.trigger)} <span class="muted">${nextRun(entry.id)}</span></td>
                    <td>${entry.workflow.steps
                      .map(function (step) {
                        return step.type;
                      })
                      .join(" → ")}</td>
                  </tr>`
                : html`<tr>
                    <td><a href="/workflows/${entry.id}">${entry.id}</a></td>
                    <td colspan="3" class="failed">${t.definitionError(entry.errors)}</td>
                  </tr>`;
            })}
          </tbody>
        </table>
        <h2>${t.recentRuns}</h2>
        ${runList(props.runs)}`,
      props.slackConnected,
    );
  }

  /** id が null なら新規作成画面 */
  function editorPage(props: {
    id: string | null;
    workflow: Workflow | null;
    state: EditorState;
    runs: RunResult[];
    slackConnected: boolean;
    /** テスト実行で何が実際に起きるかの説明。省略時は t.testRunNote */
    testRunNote?: string;
  }): Html {
    const { id, workflow, state } = props;
    const base = id === null ? "/new" : `/workflows/${id}`;
    const title = workflow?.name ?? id ?? t.newWorkflow;
    return layout(
      title,
      html`
        <h2>${title}</h2>
        ${workflow?.description === undefined ? "" : html`<p class="muted">${workflow.description}</p>`}
        ${state.notice === undefined ? "" : html`<p class="notice">${state.notice}</p>`}
        ${
          state.errors === undefined
            ? ""
            : html`<div class="errors"><ul>${state.errors.map(function (error) {
                return html`<li>${error}</li>`;
              })}</ul></div>`
        }
        ${readOnly ? html`<p class="muted">${t.readOnlyNote}</p>` : ""}
        ${workflow === null ? "" : flow(workflow)}
        <form method="post" action="${base}">
          <div class="grid">
            <div>
              <h2>${t.definition}</h2>
              ${
                readOnly
                  ? html`<textarea name="source" rows="24" spellcheck="false" readonly>${state.source}</textarea>`
                  : html`<textarea name="source" rows="24" spellcheck="false">${state.source}</textarea>`
              }
            </div>
            <div>
              <h2>${t.testInput}</h2>
              <textarea name="payload" rows="12" spellcheck="false">${state.payload}</textarea>
              <p class="muted">${props.testRunNote ?? (readOnly ? t.testRunNoteReadOnly : t.testRunNote)}</p>
            </div>
          </div>
          <div class="actions">
            ${readOnly ? "" : html`<button class="primary" type="submit">${id === null ? t.create : t.save}</button>`}
            <button type="submit" formaction="${base}/test">${t.testRun}</button>
          </div>
        </form>
        ${state.testRun === undefined ? "" : html`<h2>${t.testResult}</h2>${runDetail(state.testRun)}`}
        ${id === null ? "" : html`<h2>${t.recentRuns}</h2>${runList(props.runs)}`}`,
      props.slackConnected,
    );
  }

  function runPage(run: RunResult, slackConnected: boolean): Html {
    return layout(
      t.runTitle(run.workflowName),
      html`<h2>${t.runHeading(html`<a href="/workflows/${run.workflowId}">${run.workflowName}</a>`)}</h2>
        ${runDetail(run)}`,
      slackConnected,
    );
  }

  function notFoundPage(slackConnected: boolean): Html {
    return layout(
      t.notFound,
      html`<p>${t.notFoundBody(function (label) {
        return html`<a href="/">${label}</a>`;
      })}</p>`,
      slackConnected,
    );
  }

  return { indexPage, editorPage, runPage, notFoundPage };
}

export type Views = ReturnType<typeof createViews>;
