import { Cron } from "croner";
import { parse as parseYaml } from "yaml";
// 名前空間で読むと、使わない部分（各言語のエラー文など）をデモのバンドルから落とせる
import * as z from "zod";

export type JsonValue = string | number | boolean | null | JsonValue[] | JsonObject;
export type JsonObject = { [key: string]: JsonValue };

const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

/** ワークフロー id はファイル名にも使うので、この形だけを許す */
export function isWorkflowId(value: string): boolean {
  return ID_PATTERN.test(value);
}

function isValidRegExp(pattern: string): boolean {
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}

function isValidCron(expression: string, timezone: string | undefined): boolean {
  try {
    // croner は不正なタイムゾーンを登録時には弾かないので、先に確かめる
    if (timezone !== undefined && !isValidTimeZone(timezone)) {
      return false;
    }
    new Cron(expression, { paused: true, timezone }).stop();
    return true;
  } catch {
    return false;
  }
}

function isValidTimeZone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

const regExpPattern = z.string().min(1).refine(isValidRegExp, "正規表現として不正");

const triggerSchema = z.discriminatedUnion("type", [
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

const idSchema = z.string().regex(ID_PATTERN, "英小文字・数字・ハイフンにする");

/** 要素の中を指すドット区切りのパス（`user.name` など） */
const pathSchema = z
  .string()
  .regex(/^[\w-]+(\.[\w-]+)*$/, "ドット区切りのパスにする（user.name など）");

const TEXT_OPERATORS = ["equals", "notEquals", "contains", "matches"] as const;
const NUMBER_OPERATORS = ["gt", "gte", "lt", "lte"] as const;
const COMPARISON_OPERATORS = [...TEXT_OPERATORS, ...NUMBER_OPERATORS, "exists"] as const;

/** 読み込んだ後の比べ方。YAML の `equals: x` は `{ operator: "equals", operand: "x" }` になる */
export type Comparison = { value: string } & (
  | { operator: (typeof TEXT_OPERATORS)[number]; operand: string }
  | { operator: (typeof NUMBER_OPERATORS)[number]; operand: number }
  | { operator: "exists"; operand: boolean }
);

/** `value`（テンプレート）を 1 つの演算子で比べる。n8n の IF の 1 行に当たる */
const comparisonSchema = z
  .object({
    value: z.string(),
    equals: z.string().optional(),
    notEquals: z.string().optional(),
    contains: z.string().optional(),
    matches: regExpPattern.optional(),
    gt: z.number().optional(),
    gte: z.number().optional(),
    lt: z.number().optional(),
    lte: z.number().optional(),
    exists: z.boolean().optional(),
  })
  .strict()
  .refine(
    function (comparison) {
      return (
        COMPARISON_OPERATORS.filter(function (op) {
          return comparison[op] !== undefined;
        }).length === 1
      );
    },
    { message: `比べ方を 1 つだけ書く（${COMPARISON_OPERATORS.join(" / ")}）` },
  )
  .transform(function ({ value, ...operators }): Comparison {
    for (const operator of TEXT_OPERATORS) {
      const operand = operators[operator];
      if (operand !== undefined) {
        return { value, operator, operand };
      }
    }
    for (const operator of NUMBER_OPERATORS) {
      const operand = operators[operator];
      if (operand !== undefined) {
        return { value, operator, operand };
      }
    }
    // refine で 1 つだけあると確かめたので、残りは exists
    return { value, operator: "exists", operand: operators.exists === true };
  });

const conditionSchema = z.union([
  comparisonSchema,
  z.object({ all: z.array(comparisonSchema).min(1) }).strict(),
  z.object({ any: z.array(comparisonSchema).min(1) }).strict(),
]);

/** どのステップにも書ける項目。`if` が偽ならそのステップだけ飛ばす */
const stepBase = { id: idSchema, if: conditionSchema.optional() };

const MAX_WAIT_SECONDS = 3600;
const MAX_LLM_TOKENS = 16_000;
const MAX_LLM_TIMEOUT_SECONDS = 600;
const MAX_LLM_RETRIES = 5;
export const DEFAULT_LLM_MODEL = "claude-opus-5-5";
export const MAX_LOOP_ITEMS = 100;
export const MAX_LIST_ITEMS = 10_000;

const basicStepSchemas = [
  z.object({ ...stepBase, type: z.literal("template"), text: z.string() }),
  z.object({
    ...stepBase,
    type: z.literal("http"),
    url: z.string().min(1),
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).default("GET"),
    headers: z.record(z.string(), z.string()).optional(),
    body: z.string().optional(),
    /** テスト実行でも GET 以外を本当に送る（既定は送らない） */
    sendInTest: z.boolean().default(false),
  }),
  z.object({
    ...stepBase,
    type: z.literal("slack.post"),
    channel: z.string().optional(),
    text: z.string().min(1),
    thread: z.boolean().default(false),
  }),
  z.object({ ...stepBase, type: z.literal("set"), values: z.record(z.string(), z.json()) }),
  z.object({ ...stepBase, type: z.literal("filter"), condition: conditionSchema }),
  z.object({ ...stepBase, type: z.literal("fail"), message: z.string().min(1) }),
  z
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
    ),
  z.object({
    ...stepBase,
    type: z.literal("workflow"),
    /** 呼ぶワークフローの id。保存済みで定義が正しいものだけ呼べる */
    workflow: idSchema,
    /** 呼んだ先の `trigger` になる値（中の文字列をテンプレートとして描画する） */
    input: z.record(z.string(), z.json()).default({}),
  }),
  z.object({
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
  }),
  z.object({
    ...stepBase,
    type: z.literal("wait"),
    seconds: z.number().positive().max(MAX_WAIT_SECONDS),
  }),
  z.object({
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
  }),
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

const workflowSchema = z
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
