import * as z from "zod";
import { conditionSchema } from "./condition.ts";
import { idSchema } from "./fields.ts";
import { stepBase } from "./step-base.ts";

// 流れを決めるステップ（止める・失敗させる・別のワークフローを呼ぶ）

export const filterStepSchema = z.object({
  ...stepBase,
  type: z.literal("filter"),
  condition: conditionSchema,
});

export const failStepSchema = z.object({
  ...stepBase,
  type: z.literal("fail"),
  message: z.string().min(1),
});

export const workflowStepSchema = z.object({
  ...stepBase,
  type: z.literal("workflow"),
  /** 呼ぶワークフローの id。保存済みで定義が正しいものだけ呼べる */
  workflow: idSchema,
  /** 呼んだ先の `trigger` になる値（中の文字列をテンプレートとして描画する） */
  input: z.record(z.string(), z.json()).default({}),
});
