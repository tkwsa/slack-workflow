import { html } from "hono/html";
import type { RunResult, StepResult } from "../workflow/engine.ts";
import type { Html, Messages } from "./messages.ts";
import { stepRow } from "./step-row.ts";
import { formatJson, formatTime } from "./view-common.ts";

function headerRow(headers: string[]): Html {
  return html`<thead><tr>${headers.map(function (header) {
    return html`<th>${header}</th>`;
  })}</tr></thead>`;
}

function stepTable(t: Messages, steps: StepResult[]): Html {
  return html`<table>
    ${headerRow(t.stepHeaders)}
    <tbody>${steps.map(function (step) {
      return stepRow(t, step);
    })}</tbody>
  </table>`;
}

/** 1 回の実行の結果。onError を動かしたときはその結果も下に並べる */
export function runDetail(t: Messages, run: RunResult): Html {
  return html`
  <p>
    <span class="${run.status}">${run.status}</span>
    <span class="badge">${t.runMode(run.mode)}</span>
    <span class="badge">${run.source}</span>
    <span class="muted">${formatTime(t, run.startedAt)}</span>
    ${run.stoppedBy === undefined ? "" : html`<span class="badge">${t.stoppedBy(run.stoppedBy)}</span>`}
  </p>
  <details><summary>${t.triggerInput}</summary><pre>${formatJson(run.trigger)}</pre></details>
  ${stepTable(t, run.steps)}
  ${
    run.onError === undefined
      ? ""
      : html`<h3>${t.onError}</h3>
        ${stepTable(t, run.onError)}`
  }`;
}

export function runList(t: Messages, runs: RunResult[]): Html {
  return runs.length === 0
    ? html`<p class="muted">${t.noRuns}</p>`
    : html`<table>
        ${headerRow(t.runHeaders)}
        <tbody>
          ${runs.map(function (run) {
            return html`<tr>
              <td><a href="/runs/${run.id}">${formatTime(t, run.startedAt)}</a></td>
              <td><a href="/workflows/${run.workflowId}">${run.workflowName}</a></td>
              <td>${run.mode} / ${run.source}</td>
              <td class="${run.status}">${run.status}</td>
            </tr>`;
          })}
        </tbody>
      </table>`;
}
