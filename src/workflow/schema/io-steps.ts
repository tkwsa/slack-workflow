import * as z from "zod";
import { conditionSchema, stepBase } from "./condition.ts";
import { idSchema } from "./fields.ts";

const MAX_WAIT_SECONDS = 3600;

// 外とやり取りするステップと、流れを決めるステップ

export const templateStepSchema = z.object({
  ...stepBase,
  type: z.literal("template"),
  text: z.string(),
});

export const httpStepSchema = z.object({
  ...stepBase,
  type: z.literal("http"),
  url: z.string().min(1),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).default("GET"),
  headers: z.record(z.string(), z.string()).optional(),
  body: z.string().optional(),
  /** テスト実行でも GET 以外を本当に送る（既定は送らない） */
  sendInTest: z.boolean().default(false),
});

export const slackPostStepSchema = z.object({
  ...stepBase,
  type: z.literal("slack.post"),
  channel: z.string().optional(),
  text: z.string().min(1),
  thread: z.boolean().default(false),
});

export const setStepSchema = z.object({
  ...stepBase,
  type: z.literal("set"),
  values: z.record(z.string(), z.json()),
});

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

export const waitStepSchema = z.object({
  ...stepBase,
  type: z.literal("wait"),
  seconds: z.number().positive().max(MAX_WAIT_SECONDS),
});
