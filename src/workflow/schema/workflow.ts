import * as z from "zod";
import {
  httpStepSchema,
  llmStepSchema,
  slackPostStepSchema,
  waitStepSchema,
} from "./effect-steps.ts";
import { idSchema } from "./fields.ts";
import { failStepSchema, filterStepSchema, workflowStepSchema } from "./flow-steps.ts";
import { stepBase } from "./step-base.ts";
import { triggerSchema } from "./trigger.ts";
import {
  datetimeStepSchema,
  listStepSchema,
  setStepSchema,
  templateStepSchema,
} from "./value-steps.ts";

export const MAX_LOOP_ITEMS = 100;
export const MAX_LIST_ITEMS = 10_000;

const basicStepSchemas = [
  templateStepSchema,
  httpStepSchema,
  slackPostStepSchema,
  setStepSchema,
  filterStepSchema,
  failStepSchema,
  listStepSchema,
  workflowStepSchema,
  datetimeStepSchema,
  waitStepSchema,
  llmStepSchema,
] as const;

const basicStepSchema = z.discriminatedUnion("type", basicStepSchemas);

const loopStepSchema = z.object({
  ...stepBase,
  type: z.literal("loop"),
  /** 配列になるテンプレート（`{{ steps.fetch.body.items }}` のように 1 つだけ書く） */
  items: z.string().min(1),
  /** 要素ごとに順に実行するステップ。入れ子の loop は書けない */
  steps: z.array(basicStepSchema).min(1),
});

const stepSchema = z.discriminatedUnion("type", [...basicStepSchemas, loopStepSchema]);

export const workflowSchema = z
  .object({
    id: idSchema,
    name: z.string().min(1),
    description: z.string().optional(),
    trigger: triggerSchema,
    steps: z.array(stepSchema).min(1),
    /** steps のどれかが失敗したときだけ、上から順に動かすステップ。`error.stepId` `error.message` を引ける */
    onError: z.array(stepSchema).min(1).optional(),
  })
  .superRefine(function (workflow, ctx) {
    // loop の中のステップも `steps.<id>` で引くので、全体で重複させない
    const seen = new Set<string>();
    function check(id: string, path: (string | number)[]): void {
      if (seen.has(id)) {
        ctx.addIssue({ code: "custom", message: `ステップ id「${id}」が重複している`, path });
      }
      seen.add(id);
    }
    // onError のステップも steps の出力と同じ `steps.<id>` に書くので、合わせて重複させない
    for (const key of ["steps", "onError"] as const) {
      (workflow[key] ?? []).forEach(function (step, index) {
        check(step.id, [key, index, "id"]);
        if (step.type === "loop") {
          step.steps.forEach(function (inner, innerIndex) {
            check(inner.id, [key, index, "steps", innerIndex, "id"]);
          });
        }
      });
    }
  });
