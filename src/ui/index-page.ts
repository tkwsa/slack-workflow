import { html } from "hono/html";
import type { ScheduledJob } from "../scheduler.ts";
import type { RunResult } from "../workflow/engine.ts";
import type { WorkflowEntry } from "../workflow/store.ts";
import { describeTrigger } from "./flow.ts";
import { layout } from "./layout.ts";
import type { Html } from "./messages.ts";
import { runList } from "./runs.ts";
import { formatTime, type ViewContext } from "./view-common.ts";

export type IndexPageProps = {
  entries: WorkflowEntry[];
  runs: RunResult[];
  jobs: ScheduledJob[];
  slackConnected: boolean;
};

/** ワークフローの一覧と直近の実行 */
export function indexPage({ t, readOnly }: ViewContext, props: IndexPageProps): Html {
  function nextRun(id: string): string {
    const job = props.jobs.find(function (item) {
      return item.workflowId === id;
    });
    return job?.nextRun ? t.nextRun(formatTime(t, job.nextRun)) : "";
  }
  return layout(
    t,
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
                  <td>${describeTrigger(t, entry.workflow.trigger)} <span class="muted">${nextRun(entry.id)}</span></td>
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
      ${runList(t, props.runs)}`,
    props.slackConnected,
  );
}
