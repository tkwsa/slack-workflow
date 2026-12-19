import type { RunResult, StepResult } from "../../workflow/engine.ts";
import type { Step, Workflow } from "../../workflow/schema.ts";
import { sampleInput } from "../../workflow/trigger-input.ts";
import { splitPath } from "./yaml-document.ts";

/** 定義の中のステップ id をすべて（loop の中と onError も）集める */
export function stepIds(workflow: Workflow): Set<string> {
  const ids = new Set<string>();
  for (const step of [...workflow.steps, ...(workflow.onError ?? [])]) {
    ids.add(step.id);
    if (step.type === "loop") {
      for (const inner of step.steps) {
        ids.add(inner.id);
      }
    }
  }
  return ids;
}

function outputKeys(results: StepResult[] | undefined, id: string): string[] {
  const output = results?.find(function (result) {
    return result.id === id;
  })?.output;
  return typeof output === "object" && output !== null && !Array.isArray(output)
    ? Object.keys(output)
    : [];
}

function stepVariables(steps: Step[], results: StepResult[] | undefined): string[] {
  return steps.flatMap(function (step) {
    const keys = outputKeys(results, step.id).map(function (key) {
      return `steps.${step.id}.${key}`;
    });
    return [`steps.${step.id}`, ...keys];
  });
}

/**
 * path のステップから引ける値（テンプレートの `{{ }}` に書くパス）。トリガーの入力、前にあるステップの出力、
 * loop の中なら item と index、onError なら error。最後の実行があれば、出力の 1 段目のキーも足す
 */
export function variablesAt(workflow: Workflow, path: string, run: RunResult | null): string[] {
  const trigger = Object.keys(run?.trigger ?? sampleInput(workflow.trigger)).map(function (key) {
    return `trigger.${key}`;
  });
  const parts = path.split(".");
  const top = Number(parts[1]);
  if (parts[0] === "onError") {
    const handlers = workflow.onError?.slice(0, top) ?? [];
    const before = [...stepVariables(workflow.steps, run?.steps), "error.stepId", "error.message"];
    return [...trigger, ...before, ...stepVariables(handlers, run?.onError)];
  }
  const outer = stepVariables(workflow.steps.slice(0, top), run?.steps);
  const loop = workflow.steps[top];
  if (parts.length <= 2 || loop?.type !== "loop") {
    return [...trigger, ...outer];
  }
  const inner = loop.steps.slice(0, splitPath(path).index);
  return [...trigger, ...outer, "item", "index", ...stepVariables(inner, undefined)];
}
