import { Cron } from "croner";
import { parse as parseYaml } from "yaml";
import { z } from "zod";

export type JsonValue = string | number | boolean | null | JsonValue[] | JsonObject;
export type JsonObject = { [key: string]: JsonValue };

const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

/** ワークフロー id はファイル名にも使うので、この形だけを許す */
export const isWorkflowId = (value: string): boolean => ID_PATTERN.test(value);

const isValidRegExp = (pattern: string): boolean => {
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
};

const isValidCron = (expression: string, timezone: string | undefined): boolean => {
  try {
    // croner は不正なタイムゾーンを登録時には弾かないので、先に確かめる
    if (timezone !== undefined) new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    new Cron(expression, { paused: true, timezone }).stop();
    return true;
  } catch {
    return false;
  }
};

const regExpPattern = z.string().min(1).refine(isValidRegExp, "正規表現として不正");

const triggerSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("command"),
    command: z.string().regex(/^\/[a-z0-9_-]+$/, "/ で始まるコマンド名にする"),
  }),
  z.object({ type: z.literal("message"), pattern: regExpPattern }),
  z.object({ type: z.literal("mention"), pattern: regExpPattern.optional() }),
  z
    .object({
      type: z.literal("schedule"),
      cron: z.string().min(1),
      timezone: z.string().optional(),
      channel: z.string().min(1),
    })
    .refine((trigger) => isValidCron(trigger.cron, trigger.timezone), {
      message: "cron 式またはタイムゾーンが不正",
      path: ["cron"],
    }),
]);

const idSchema = z.string().regex(ID_PATTERN, "英小文字・数字・ハイフンにする");

const stepSchema = z.discriminatedUnion("type", [
  z.object({ id: idSchema, type: z.literal("template"), text: z.string() }),
  z.object({
    id: idSchema,
    type: z.literal("http"),
    url: z.string().min(1),
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).default("GET"),
    headers: z.record(z.string(), z.string()).optional(),
    body: z.string().optional(),
  }),
  z.object({
    id: idSchema,
    type: z.literal("slack.post"),
    channel: z.string().optional(),
    text: z.string().min(1),
    thread: z.boolean().default(false),
  }),
]);

const workflowSchema = z
  .object({
    id: idSchema,
    name: z.string().min(1),
    description: z.string().optional(),
    trigger: triggerSchema,
    steps: z.array(stepSchema).min(1),
  })
  .superRefine((workflow, ctx) => {
    const seen = new Set<string>();
    workflow.steps.forEach((step, index) => {
      if (seen.has(step.id)) {
        ctx.addIssue({
          code: "custom",
          message: `ステップ id「${step.id}」が重複している`,
          path: ["steps", index, "id"],
        });
      }
      seen.add(step.id);
    });
  });

export type Workflow = z.infer<typeof workflowSchema>;
export type Trigger = Workflow["trigger"];
export type Step = Workflow["steps"][number];
export type StepType = Step["type"];

export type ParseResult = { ok: true; workflow: Workflow } | { ok: false; errors: string[] };

/** YAML 文字列をワークフロー定義として読み、検証する */
export const parseWorkflow = (source: string): ParseResult => {
  let raw: JsonValue;
  try {
    raw = parseYaml(source) as JsonValue;
  } catch (error) {
    return { ok: false, errors: [`YAML の構文エラー: ${(error as Error).message}`] };
  }
  const result = workflowSchema.safeParse(raw);
  if (result.success) return { ok: true, workflow: result.data };
  return {
    ok: false,
    errors: result.error.issues.map((issue) => {
      const path = issue.path.join(".");
      return path === "" ? issue.message : `${path}: ${issue.message}`;
    }),
  };
};
