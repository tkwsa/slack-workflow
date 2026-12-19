import type { Step, Workflow } from "../../workflow/schema.ts";

/** 定義の中のステップと、その path（`steps.0`、`steps.2.steps.1`、`onError.0`）をすべて並べる */
export function allSteps(workflow: Workflow): { path: string; step: Step }[] {
  const found: { path: string; step: Step }[] = [];
  for (const key of ["steps", "onError"] as const) {
    (workflow[key] ?? []).forEach(function (step, index) {
      found.push({ path: `${key}.${index}`, step });
      if (step.type === "loop") {
        step.steps.forEach(function (inner, innerIndex) {
          found.push({ path: `${key}.${index}.steps.${innerIndex}`, step: inner });
        });
      }
    });
  }
  return found;
}

export function stepAt(workflow: Workflow, path: string): Step | undefined {
  return allSteps(workflow).find(function (entry) {
    return entry.path === path;
  })?.step;
}

export function pathOf(workflow: Workflow, id: string): string | undefined {
  return allSteps(workflow).find(function (entry) {
    return entry.step.id === id;
  })?.path;
}
