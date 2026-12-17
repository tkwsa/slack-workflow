import { html } from "hono/html";
import type { StepResult } from "../workflow/engine.ts";
import type { Html, Messages } from "./messages.ts";
import { formatJson } from "./view-common.ts";

function skipText(t: Messages, step: StepResult): string | undefined {
  return step.skip === undefined ? step.reason : t.skipCause(step.skip);
}

/** 実行結果の 1 ステップ分の行。loop と workflow は中の結果を折りたたんで入れ子にする */
export function stepRow(t: Messages, step: StepResult): Html {
  function row(inner: StepResult): Html {
    return stepRow(t, inner);
  }
  const skip = skipText(t, step);
  return html`<tr>
  <td><strong>${step.id}</strong><br /><span class="badge">${step.type}</span></td>
  <td class="${step.status}">
    ${step.status}${skip === undefined ? "" : html`<br /><span class="muted">${skip}</span>`}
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
                <table><tbody>${iteration.steps.map(row)}</tbody></table>
              </div>`;
            })}
          </details>`
    }
    ${
      step.calls === undefined
        ? ""
        : html`<details><summary>${t.calls(step.calls.length)}</summary>
            <div class="iteration"><table><tbody>${step.calls.map(row)}</tbody></table></div>
          </details>`
    }
    ${step.input === undefined ? "" : html`<details><summary>input</summary><pre>${formatJson(step.input)}</pre></details>`}
    ${step.output === undefined ? "" : html`<details open><summary>output</summary><pre>${formatJson(step.output)}</pre></details>`}
  </td>
</tr>`;
}
