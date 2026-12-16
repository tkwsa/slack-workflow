import * as z from "zod";
import { isValidTimeZone, pathSchema } from "./fields.ts";
import { stepBase } from "./step-base.ts";

// 値を組み立てるステップ

export const templateStepSchema = z.object({
  ...stepBase,
  type: z.literal("template"),
  text: z.string(),
});

export const setStepSchema = z.object({
  ...stepBase,
  type: z.literal("set"),
  values: z.record(z.string(), z.json()),
});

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
