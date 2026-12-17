import { parse as parseYaml } from "yaml";
import type * as z from "zod";
import type { conditionSchema } from "./schema/condition.ts";
import { workflowSchema } from "./schema/workflow.ts";

export type { Comparison } from "./schema/condition.ts";
export { DEFAULT_LLM_MODEL } from "./schema/effect-steps.ts";
export { isWorkflowId } from "./schema/fields.ts";
export { MAX_LIST_ITEMS, MAX_LOOP_ITEMS } from "./schema/workflow.ts";

export type JsonValue = string | number | boolean | null | JsonValue[] | JsonObject;
export type JsonObject = { [key: string]: JsonValue };

export type Workflow = z.infer<typeof workflowSchema>;
export type Trigger = Workflow["trigger"];
export type Step = Workflow["steps"][number];
export type StepType = Step["type"];
export type LoopStep = Extract<Step, { type: "loop" }>;
export type WorkflowStep = Extract<Step, { type: "workflow" }>;
/** loop の中に書けるステップ */
export type BasicStep = Exclude<Step, LoopStep>;
/** ほかのステップを中に持たず、それだけで動くステップ */
export type LeafStep = Exclude<BasicStep, WorkflowStep>;
export type Condition = z.infer<typeof conditionSchema>;
export type LlmEffort = NonNullable<Extract<BasicStep, { type: "llm" }>["effort"]>;

export type ParseResult = { ok: true; workflow: Workflow } | { ok: false; errors: string[] };

/** YAML 文字列をワークフロー定義として読み、検証する */
export function parseWorkflow(source: string): ParseResult {
  let raw: JsonValue;
  try {
    raw = parseYaml(source) as JsonValue;
  } catch (error) {
    return { ok: false, errors: [`YAML の構文エラー: ${(error as Error).message}`] };
  }
  const result = workflowSchema.safeParse(raw);
  if (result.success) {
    return { ok: true, workflow: result.data };
  }
  return {
    ok: false,
    errors: result.error.issues.map(function (issue) {
      const path = issue.path.join(".");
      return path === "" ? issue.message : `${path}: ${issue.message}`;
    }),
  };
}
