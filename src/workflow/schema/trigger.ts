import * as z from "zod";
import { isValidCron, regExpPattern } from "./fields.ts";

export const triggerSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("command"),
    command: z.string().regex(/^\/[a-z0-9_-]+$/, "/ で始まるコマンド名にする"),
  }),
  z.object({
    type: z.literal("message"),
    pattern: regExpPattern,
    /** ほかの bot（監視ツールのアラートなど）の投稿でも起動する。tasuki 自身の投稿では起動しない */
    bots: z.boolean().default(false),
  }),
  z.object({
    type: z.literal("mention"),
    pattern: regExpPattern.optional(),
    bots: z.boolean().default(false),
  }),
  z
    .object({
      type: z.literal("schedule"),
      cron: z.string().min(1),
      timezone: z.string().optional(),
      channel: z.string().min(1),
    })
    .refine(
      function (trigger) {
        return isValidCron(trigger.cron, trigger.timezone);
      },
      {
        message: "cron 式またはタイムゾーンが不正",
        path: ["cron"],
      },
    ),
]);
