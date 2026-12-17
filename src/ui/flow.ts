import { html } from "hono/html";
import type { Step, Trigger, Workflow } from "../workflow/schema.ts";
import type { Html, Messages } from "./messages.ts";
import { stepFields } from "./step-fields.ts";
import { type Field, opt } from "./view-common.ts";

export function describeTrigger(t: Messages, trigger: Trigger): string {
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

/** ステップを矢印でつないで並べる */
function stepChain(t: Messages, steps: Step[]): Html {
  return html`<div class="flow">
    ${steps.map(function (step, index) {
      return html`${index === 0 ? "" : html`<span class="arrow">→</span>`}${stepNode(t, step)}`;
    })}
  </div>`;
}

function stepNode(t: Messages, step: Step): Html {
  return node(
    step.type,
    step.id,
    stepFields(t, step),
    "step",
    step.type === "loop" ? stepChain(t, step.steps) : "",
  );
}

/** トリガーからステップまでを左から右へ並べる。onError は下の段に並べる */
export function flow(t: Messages, workflow: Workflow): Html {
  return html`<div class="flow">
    ${node("trigger", describeTrigger(t, workflow.trigger), triggerFields(workflow.trigger), "trigger")}
    ${workflow.steps.map(function (step) {
      return html`<span class="arrow">→</span>${stepNode(t, step)}`;
    })}
  </div>
  ${
    workflow.onError === undefined
      ? ""
      : html`<h3 class="muted">${t.onError}</h3>
        ${stepChain(t, workflow.onError)}`
  }`;
}
