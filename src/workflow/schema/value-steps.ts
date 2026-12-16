import * as z from "zod";
import { stepBase } from "./condition.ts";
import { isValidTimeZone, pathSchema } from "./fields.ts";

const MAX_LLM_TOKENS = 16_000;
const MAX_LLM_TIMEOUT_SECONDS = 600;
const MAX_LLM_RETRIES = 5;
export const DEFAULT_LLM_MODEL = "claude-opus-5-5";

// 値を組み立てるステップ

export const listStepSchema = z
  .object({
    ...stepBase,
    type: z.literal("list"),
    /** 配列になるテンプレート（`{{ steps.fetch.body.items }}` のように 1 つだけ書く） */
    items: z.string().min(1),
    /** 重複を除く。true なら要素そのもの、パスならその値で比べ、先に出たものを残す */
    unique: z.union([z.literal(true), pathSchema]).optional(),
    /** 並べ替える。by を省くと要素そのもので比べる */
    sort: z
      .object({ by: pathSchema.optional(), order: z.enum(["asc", "desc"]).default("asc") })
      .strict()
      .optional(),
    limit: z.number().int().positive().optional(),
    /** 各要素からこのパスの値だけを取り出す */
    pluck: pathSchema.optional(),
  })
  .refine(
    function (step) {
      return [step.unique, step.sort, step.limit, step.pluck].some(function (value) {
        return value !== undefined;
      });
    },
    { message: "unique / sort / limit / pluck のどれかを書く" },
  );

export const datetimeStepSchema = z.object({
  ...stepBase,
  type: z.literal("datetime"),
  /** 日時になるテンプレート（ISO 8601 か UNIX 秒）。省略すると今 */
  value: z.string().min(1).optional(),
  add: z
    .object({
      days: z.number().optional(),
      hours: z.number().optional(),
      minutes: z.number().optional(),
      seconds: z.number().optional(),
    })
    .strict()
    .optional(),
  timezone: z.string().default("UTC").refine(isValidTimeZone, "タイムゾーンが不正"),
});

export const llmStepSchema = z.object({
  ...stepBase,
  type: z.literal("llm"),
  prompt: z.string().min(1),
  system: z.string().optional(),
  model: z.string().min(1).default(DEFAULT_LLM_MODEL),
  maxTokens: z.number().int().positive().max(MAX_LLM_TOKENS).default(4096),
  effort: z.enum(["low", "medium", "high", "xhigh", "max"]).optional(),
  // SDK の既定（10 分・再試行 2 回）は、Slack から動かすワークフローには長すぎる
  timeoutSeconds: z.number().positive().max(MAX_LLM_TIMEOUT_SECONDS).default(60),
  maxRetries: z.number().int().min(0).max(MAX_LLM_RETRIES).default(1),
});
