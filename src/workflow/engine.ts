import { evaluate } from "./condition.ts";
import {
  type JsonObject,
  type JsonValue,
  type LeafStep,
  type LlmEffort,
  type LoopStep,
  MAX_LIST_ITEMS,
  MAX_LOOP_ITEMS,
  type Step,
  type StepType,
  type Workflow,
  type WorkflowStep,
} from "./schema.ts";
import { isObject, lookup, render, resolve } from "./template.ts";

export type RunMode = "live" | "test";
export type RunSource = "slack" | "schedule" | "ui";
export type StepStatus = "succeeded" | "failed" | "skipped";

export type SlackMessage = { channel: string; text: string; threadTs?: string };

export type PostedMessage = { channel: string; ts: string; dryRun?: true };

export interface SlackPoster {
  postMessage(message: SlackMessage): Promise<PostedMessage>;
}

/** 投稿せずに投稿内容だけを返す。テスト実行で使う */
export const dryRunSlack: SlackPoster = {
  async postMessage({ channel }) {
    return { channel, ts: "", dryRun: true };
  },
};

/** dry-run なら実際には待たない */
export type Sleep = (ms: number) => Promise<{ dryRun?: true }>;

const realSleep: Sleep = function (ms) {
  return new Promise(function (done) {
    setTimeout(function () {
      return done({});
    }, ms);
  });
};

/** 待たずに終える。テスト実行で使う */
export const dryRunSleep: Sleep = async function () {
  return { dryRun: true };
};

export type LlmRequest = {
  model: string;
  system?: string;
  prompt: string;
  maxTokens: number;
  effort?: LlmEffort;
  /** 1 回の試行ごとのタイムアウト */
  timeoutMs: number;
  maxRetries: number;
};

export type LlmResponse = {
  text: string;
  model: string;
  stopReason: string | null;
  usage: { inputTokens: number; outputTokens: number };
};

export interface LlmClient {
  complete(request: LlmRequest): Promise<LlmResponse>;
}

export type EngineDeps = {
  /** Slack 未設定なら null。そのとき slack.post は失敗する */
  slack: SlackPoster | null;
  fetch: typeof fetch;
  httpTimeoutMs?: number;
  /** テンプレートから `{{ env.NAME }}` で引ける値。実行結果には伏せ字で残す */
  env?: Record<string, string>;
  /** 省略時は llm ステップが失敗する */
  llm?: LlmClient;
  /** 1 回の実行で llm を呼べる回数（loop の中も数える）。省略時は DEFAULT_LLM_MAX_CALLS_PER_RUN */
  llmMaxCallsPerRun?: number;
  /** 省略時は実際に待つ */
  sleep?: Sleep;
  /** true なら GET 以外の http を（sendInTest のステップを除いて）送らない。テスト実行で使う */
  dryRunWrites?: boolean;
  /** workflow ステップが呼ぶ定義を id で引く（無い・不正なら null）。省略時は workflow ステップが失敗する */
  workflows?: (id: string) => Promise<Workflow | null>;
  /** datetime ステップの「今」。省略時は実際の時刻 */
  now?: () => Date;
};

/** skipped になった理由。画面はこれを各言語の文に直す */
export type SkipCause =
  { kind: "previous-failed" } | { kind: "stopped"; by: string } | { kind: "condition-false" };

function describeSkip(cause: SkipCause): string {
  switch (cause.kind) {
    case "previous-failed":
      return "前のステップが失敗した";
    case "stopped":
      return `${cause.by} で止まった`;
    case "condition-false":
      return "if の条件を満たさない";
  }
}

export type StepResult = {
  id: string;
  type: StepType;
  status: StepStatus;
  /** skipped の理由（ログ向けの日本語の文） */
  reason?: string;
  /** skipped の理由（画面で文言を選ぶため） */
  skip?: SkipCause;
  input?: JsonObject;
  output?: JsonValue;
  error?: string;
  durationMs: number;
  /** loop の、要素ごとのステップの結果 */
  iterations?: { index: number; item: JsonValue; steps: StepResult[] }[];
  /** workflow の、呼んだ先のステップの結果 */
  calls?: StepResult[];
};

export type RunResult = {
  id: string;
  workflowId: string;
  workflowName: string;
  mode: RunMode;
  source: RunSource;
  status: "succeeded" | "failed";
  startedAt: string;
  finishedAt: string;
  trigger: JsonObject;
  steps: StepResult[];
  /** 失敗したときの、失敗したステップと理由 */
  error?: { stepId: string; message: string };
  /** filter で止まったときの、そのステップ */
  stoppedBy?: string;
  /** 失敗して onError を動かしたときの、そのステップの結果 */
  onError?: StepResult[];
};

/** stop が true なら、残りのステップを飛ばして（失敗ではなく）終える */
type StepOutcome = { input: JsonObject; output: JsonValue; stop?: true };

const DEFAULT_HTTP_TIMEOUT_MS = 10_000;
const DEFAULT_LLM_MAX_CALLS_PER_RUN = 20;
/** workflow ステップで呼べる深さ（最初のワークフローは数えない） */
export const MAX_WORKFLOW_DEPTH = 5;
/**
 * 1 回の実行で動かせるステップの数（loop の中と呼んだ先も数え、飛ばしたものは数えない）。
 * loop の中で workflow を呼ぶと回数が掛け算で増えるので、実行全体で止める
 */
export const MAX_STEPS_PER_RUN = 1000;
// onError は steps とは別に数える（失敗した実行では、それぞれ 1000 個まで）

/** 入力や途中の出力を結果に残すための例外 */
class StepError extends Error {
  readonly input: JsonObject;
  readonly output: JsonValue | undefined;

  constructor(message: string, input: JsonObject, output?: JsonValue) {
    super(message);
    this.input = input;
    this.output = output;
  }
}

async function readBody(response: Response): Promise<JsonValue> {
  const text = await response.text();
  if (!(response.headers.get("content-type") ?? "").includes("json")) {
    return text;
  }
  try {
    return JSON.parse(text) as JsonValue;
  } catch {
    return text;
  }
}

const SECRET_MASK = "***";

/** 形を変えずに文字列だけ置き換えるので、型はそのまま返す */
type Redact = <T extends JsonValue>(value: T) => T;

/**
 * env の値を、実行結果（画面とログに出る）で伏せ字にする。
 * url / json フィルタでエスケープされた形も伏せる。短い値は誤爆が多いので対象にしない。
 */
function redactor(env: Record<string, string>): Redact {
  const secrets = [
    ...new Set(
      Object.values(env)
        .filter(function (value) {
          return value.length >= 4;
        })
        .flatMap(function (value) {
          return [value, encodeURIComponent(value), JSON.stringify(value).slice(1, -1)];
        }),
    ),
  ].sort(function (a, b) {
    return b.length - a.length;
  }); // 包含関係があっても一部が残らないよう、長い順
  function redactText(text: string): string {
    return secrets.reduce(function (masked, secret) {
      return masked.replaceAll(secret, SECRET_MASK);
    }, text);
  }
  function redactValue(value: JsonValue): JsonValue {
    if (typeof value === "string") {
      return redactText(value);
    }
    if (Array.isArray(value)) {
      return value.map(redactValue);
    }
    if (value !== null && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value).map(function ([key, item]) {
          return [key, redactValue(item)];
        }),
      );
    }
    return value;
  }
  return function <T extends JsonValue>(value: T): T {
    return redactValue(value) as T;
  };
}

function stringOrUndefined(value: JsonValue | undefined): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

type Runtime = {
  deps: EngineDeps;
  redact: Redact;
  /** この実行で llm を呼んだ回数 */
  llmCalls: number;
  /** 実行中のワークフローの id（最初のものから順に）。workflow ステップの循環を見つけるのに使う */
  callStack: string[];
  /** この実行で動かしたステップの数 */
  stepsRun: number;
  /** この実行の中で読んだ、workflow ステップが呼ぶ定義（loop の中で何度呼んでも読むのは 1 回） */
  called: Map<string, Promise<Workflow | null>>;
};

/** ワークフローを上から動かすときの文脈 */
function rootContext(trigger: JsonObject, outputs: JsonObject, env: JsonValue): JsonObject {
  return {
    trigger,
    steps: outputs,
    env,
  };
}

/** 配列になるテンプレートを描画し、配列で max 件以内であることを確かめる */
function resolveItems(template: string, context: JsonObject, max: number): JsonValue[] {
  const items = resolve(template, context);
  const input: JsonObject = { items };
  if (!Array.isArray(items)) {
    throw new StepError("items が配列にならない", input);
  }
  if (items.length > max) {
    throw new StepError(`items が ${max} 件を超える（${items.length} 件）`, input);
  }
  return items;
}

/** パスを省けば要素そのもの、書けば要素の中の値 */
function pick(item: JsonValue, path: string | undefined): JsonValue {
  return path === undefined ? item : (lookup({ item }, `item.${path}`) ?? null);
}

/** 文字列はそのまま、それ以外は JSON にして比べる */
function textKey(value: JsonValue): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}

/**
 * 数値は数値より前に並べて大小で、文字列どうしは符号位置で比べる（型が混ざっても順序が一貫する）。
 * 順序は実行環境の言語に依らない
 */
function compareKeys(a: number | string, b: number | string): number {
  if (typeof a === "number" && typeof b === "number") {
    return a - b;
  }
  if (typeof a === "number") {
    return -1;
  }
  if (typeof b === "number") {
    return 1;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

type ListStep = Extract<LeafStep, { type: "list" }>;

/** list: 重複を除く → 並べ替える → 件数を絞る → 値を取り出す、の順に当てる */
function transformList(step: ListStep, items: JsonValue[]): JsonValue[] {
  let result = items;
  if (step.unique !== undefined) {
    const path = step.unique === true ? undefined : step.unique;
    const seen = new Set<string>();
    result = result.filter(function (item) {
      const key = JSON.stringify(pick(item, path));
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
  }
  if (step.sort !== undefined) {
    const { by, order } = step.sort;
    const sign = order === "desc" ? -1 : 1;
    // 比べるたびに取り出さないよう、キーは要素ごとに 1 回だけ作る
    const keyed = result.map(function (item) {
      const key = pick(item, by);
      return { item, key: key === null || typeof key === "number" ? key : textKey(key) };
    });
    keyed.sort(function ({ key: left }, { key: right }) {
      // 値の無い要素は、昇順でも降順でも後ろに回す
      if (left === null || right === null) {
        return (left === null ? 1 : 0) - (right === null ? 1 : 0);
      }
      return sign * compareKeys(left, right);
    });
    result = keyed.map(function ({ item }) {
      return item;
    });
  }
  if (step.limit !== undefined) {
    result = result.slice(0, step.limit);
  }
  if (step.pluck !== undefined) {
    const path = step.pluck;
    result = result.map(function (item) {
      return pick(item, path);
    });
  }
  return result;
}

const UNIX_SECONDS = /^\d+(\.\d+)?$/;
/** 時差を書いた ISO 8601（末尾が Z か ±hh:mm） */
const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:?\d{2})$/i;

/**
 * 時差付きの ISO 8601 か、UNIX 秒（Slack の ts の形も含む）を読む。
 * 時差の無い日時はサーバー（デモでは見ている人）の時刻で読まれてずれるので受け付けない
 */
function parseDate(text: string): Date | null {
  const trimmed = text.trim();
  if (UNIX_SECONDS.test(trimmed)) {
    return new Date(Number(trimmed) * 1000);
  }
  if (!ISO_WITH_OFFSET.test(trimmed)) {
    return null;
  }
  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** 日時をタイムゾーンの暦に直し、テンプレートで組み立てやすい形にする */
function describeDate(date: Date, timezone: string): JsonObject {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map(function (part) {
        return [part.type, part.value];
      }),
  );
  const ymd = `${parts.year}-${parts.month}-${parts.day}`;
  const hm = `${parts.hour}:${parts.minute}`;
  return {
    iso: date.toISOString(),
    unix: Math.floor(date.getTime() / 1000),
    timezone,
    date: ymd,
    time: hm,
    datetime: `${ymd} ${hm}`,
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    weekday: parts.weekday ?? "",
  };
}

const UNIT_MS = { days: 86_400_000, hours: 3_600_000, minutes: 60_000, seconds: 1000 } as const;

async function runStep(
  step: LeafStep,
  context: JsonObject,
  runtime: Runtime,
): Promise<StepOutcome> {
  const { deps } = runtime;
  switch (step.type) {
    case "template": {
      const text = render(step.text, context);
      return { input: { text }, output: { text } };
    }
    case "http": {
      const url = render(step.url, context);
      const headers: Record<string, string> = {};
      for (const [key, value] of Object.entries(step.headers ?? {})) {
        headers[key] = render(value, context);
      }
      const body = step.body === undefined ? undefined : render(step.body, context);
      const input: JsonObject = { method: step.method, url, headers };
      if (body !== undefined) {
        input.body = body;
      }
      // 書き込みや通知になりうるリクエストは、試しに動かすときには送らない
      if (deps.dryRunWrites && step.method !== "GET" && !step.sendInTest) {
        return { input, output: { status: null, ok: true, body: null, dryRun: true } };
      }

      const response = await deps.fetch(url, {
        method: step.method,
        headers,
        body,
        signal: AbortSignal.timeout(deps.httpTimeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS),
      });
      const output: JsonObject = {
        status: response.status,
        ok: response.ok,
        body: await readBody(response),
      };
      if (!response.ok) {
        throw new StepError(`HTTP ${response.status}`, input, output);
      }
      return { input, output };
    }
    case "slack.post": {
      const channel =
        step.channel === undefined
          ? stringOrUndefined(lookup(context, "trigger.channel"))
          : render(step.channel, context);
      const text = render(step.text, context);
      const threadTs = step.thread ? stringOrUndefined(lookup(context, "trigger.ts")) : undefined;
      const input: JsonObject = { channel: channel ?? null, text };
      if (threadTs !== undefined) {
        input.threadTs = threadTs;
      }

      if (channel === undefined || channel === "") {
        throw new StepError("投稿先チャンネルが決まらない（channel を指定する）", input);
      }
      if (deps.slack === null) {
        throw new StepError("Slack が未設定（SLACK_BOT_TOKEN などの環境変数を確かめる）", input);
      }
      return { input, output: await deps.slack.postMessage({ channel, text, threadTs }) };
    }
    case "set": {
      const output = resolve(step.values, context);
      return { input: {}, output };
    }
    case "filter": {
      const passed = evaluate(step.condition, context);
      return passed
        ? { input: {}, output: { passed } }
        : { input: {}, output: { passed }, stop: true };
    }
    case "fail": {
      const message = render(step.message, context);
      throw new StepError(message, { message });
    }
    case "list": {
      const items = resolveItems(step.items, context, MAX_LIST_ITEMS);
      return { input: { items }, output: transformList(step, items) };
    }
    case "datetime": {
      const value = step.value === undefined ? undefined : render(step.value, context);
      const input: JsonObject = {
        value: value ?? null,
        timezone: step.timezone,
        ...(step.add === undefined ? {} : { add: step.add }),
      };
      const base =
        value === undefined
          ? (
              deps.now ??
              function () {
                return new Date();
              }
            )()
          : parseDate(value);
      if (base === null) {
        throw new StepError(
          `日時として読めない「${value}」（Z や +09:00 付きの ISO 8601 か UNIX 秒にする）`,
          input,
        );
      }
      // 足すのは経過時間なので、夏時間の切り替えをまたぐと暦の上では 1 時間ずれる
      const offset = Object.entries(step.add ?? {}).reduce(function (sum, [unit, amount]) {
        return sum + UNIT_MS[unit as keyof typeof UNIT_MS] * (amount ?? 0);
      }, 0);
      const date = new Date(base.getTime() + offset);
      if (Number.isNaN(date.getTime())) {
        throw new StepError("日時が扱える範囲を超える", input);
      }
      return { input, output: describeDate(date, step.timezone) };
    }
    case "wait": {
      const input: JsonObject = { seconds: step.seconds };
      const { dryRun } = await (deps.sleep ?? realSleep)(step.seconds * 1000);
      return {
        input,
        output: dryRun ? { waitedSeconds: 0, dryRun } : { waitedSeconds: step.seconds },
      };
    }
    case "llm": {
      const request: LlmRequest = {
        model: step.model,
        prompt: render(step.prompt, context),
        maxTokens: step.maxTokens,
        timeoutMs: step.timeoutSeconds * 1000,
        maxRetries: step.maxRetries,
      };
      if (step.system !== undefined) {
        request.system = render(step.system, context);
      }
      if (step.effort !== undefined) {
        request.effort = step.effort;
      }
      const input: JsonObject = { ...request };
      if (deps.llm === undefined) {
        throw new StepError("LLM が未設定", input);
      }
      const maxCalls = deps.llmMaxCallsPerRun ?? DEFAULT_LLM_MAX_CALLS_PER_RUN;
      if (runtime.llmCalls >= maxCalls) {
        throw new StepError(`llm を呼べるのは 1 回の実行で ${maxCalls} 回まで`, input);
      }
      // 失敗した呼び出しも課金されうるので、呼ぶ前に数える
      runtime.llmCalls += 1;
      let response: LlmResponse;
      try {
        response = await deps.llm.complete(request);
      } catch (caught) {
        throw new StepError((caught as Error).message, input);
      }
      const output: JsonObject = { ...response, usage: { ...response.usage } };
      if (response.stopReason === "refusal") {
        throw new StepError("LLM が応答を断った（stop_reason: refusal）", input, output);
      }
      // 途中で切れた返答を後続のステップ（Slack への投稿など）に流さない
      if (response.stopReason === "max_tokens") {
        throw new StepError("LLM の返答が maxTokens で切れた（maxTokens を増やす）", input, output);
      }
      if (response.stopReason === "model_context_window_exceeded") {
        throw new StepError("LLM の返答が文脈長の上限で切れた（prompt を短くする）", input, output);
      }
      return { input, output };
    }
  }
}

type Sequence = {
  results: StepResult[];
  error?: RunResult["error"];
  /** filter で止まったステップ */
  stoppedBy?: string;
};

function elapsed(begin: number): number {
  return Math.round(performance.now() - begin);
}

function succeededResult(
  step: Step,
  input: JsonObject,
  output: JsonValue,
  begin: number,
  redact: Redact,
): StepResult {
  return {
    id: step.id,
    type: step.type,
    status: "succeeded",
    input: redact(input),
    output: redact(output),
    durationMs: elapsed(begin),
  };
}

function failedResult(step: Step, caught: unknown, begin: number, redact: Redact): StepResult {
  const result: StepResult = {
    id: step.id,
    type: step.type,
    status: "failed",
    error: redact((caught as Error).message),
    durationMs: elapsed(begin),
  };
  if (caught instanceof StepError) {
    result.input = redact(caught.input);
    if (caught.output !== undefined) {
      result.output = redact(caught.output);
    }
  }
  return result;
}

/**
 * loop: 要素ごとに中のステップを順に実行する。中で filter が止めた要素は出力から外す。
 * どれかの要素で失敗したら、その時点で loop ごと失敗にする。
 */
async function runLoop(
  step: LoopStep,
  context: JsonObject,
  outputs: JsonObject,
  runtime: Runtime,
): Promise<StepResult> {
  const begin = performance.now();
  let items: JsonValue[];
  try {
    items = resolveItems(step.items, context, MAX_LOOP_ITEMS);
  } catch (caught) {
    return failedResult(step, caught, begin, runtime.redact);
  }
  const input: JsonObject = { items };
  function fail(message: string): StepResult {
    return failedResult(step, new StepError(message, input), begin, runtime.redact);
  }

  const iterations: NonNullable<StepResult["iterations"]> = [];
  const output: JsonObject[] = [];
  for (const [index, item] of items.entries()) {
    // 要素ごとの出力は外のステップの出力に重ねて引けるようにし、要素が変わったら捨てる
    const iterationOutputs: JsonObject = { ...outputs };
    const iterationContext: JsonObject = { ...context, steps: iterationOutputs, item, index };
    const sequence = await runSequence(step.steps, iterationContext, iterationOutputs, runtime);
    iterations.push({ index, item: runtime.redact(item), steps: sequence.results });
    if (sequence.error !== undefined) {
      const result = fail(`${index} 件目の ${sequence.error.stepId}: ${sequence.error.message}`);
      result.iterations = iterations;
      return result;
    }
    if (sequence.stoppedBy === undefined) {
      output.push(
        Object.fromEntries(
          step.steps.map(function (inner) {
            return [inner.id, iterationOutputs[inner.id] ?? null];
          }),
        ),
      );
    }
  }
  outputs[step.id] = output;
  return { ...succeededResult(step, input, output, begin, runtime.redact), iterations };
}

/**
 * workflow: 別のワークフローを、input を trigger にして実行する。
 * 呼んだ先の各ステップの出力（`{ <ステップ id>: 出力 }`）をこのステップの出力にする。
 * 呼んだ先のどれかが失敗したら、このステップも失敗にする。
 */
async function runCall(
  step: WorkflowStep,
  context: JsonObject,
  outputs: JsonObject,
  runtime: Runtime,
): Promise<StepResult> {
  const begin = performance.now();
  const resolved = resolve(step.input, context);
  const input: JsonObject = { workflow: step.workflow, input: resolved };
  function fail(message: string): StepResult {
    return failedResult(step, new StepError(message, input), begin, runtime.redact);
  }
  const { callStack, deps } = runtime;
  if (callStack.includes(step.workflow)) {
    return fail(`呼び出しが循環している（${[...callStack, step.workflow].join(" → ")}）`);
  }
  if (callStack.length > MAX_WORKFLOW_DEPTH) {
    return fail(`ワークフローを呼べる深さは ${MAX_WORKFLOW_DEPTH} 段まで`);
  }
  const { workflows } = deps;
  if (workflows === undefined) {
    return fail("ワークフローを呼ぶ仕組みが未設定");
  }
  let loading = runtime.called.get(step.workflow);
  if (loading === undefined) {
    loading = workflows(step.workflow);
    runtime.called.set(step.workflow, loading);
  }
  const target = await loading;
  if (target === null) {
    return fail(`ワークフロー「${step.workflow}」が無いか、定義が正しくない`);
  }

  const callOutputs: JsonObject = {};
  const callContext = rootContext(
    isObject(resolved) ? resolved : {},
    callOutputs,
    context.env ?? {},
  );
  callStack.push(step.workflow);
  let sequence: Sequence;
  try {
    sequence = await runSequence(target.steps, callContext, callOutputs, runtime);
  } finally {
    callStack.pop();
  }
  if (sequence.error !== undefined) {
    const result = fail(`${step.workflow} の ${sequence.error.stepId}: ${sequence.error.message}`);
    result.calls = sequence.results;
    return result;
  }
  outputs[step.id] = callOutputs;
  // 結果には、呼んだ先の各ステップの（伏せ字にした）出力をそのまま使い、同じ値を二重に持たない
  const output: JsonObject = Object.fromEntries(
    sequence.results.flatMap(function (result) {
      return result.status === "succeeded" && result.output !== undefined
        ? [[result.id, result.output]]
        : [];
    }),
  );
  return {
    ...succeededResult(step, input, {}, begin, runtime.redact),
    output,
    calls: sequence.results,
  };
}

/** ほかのステップを中に持つステップを動かす */
function runComposite(
  step: LoopStep | WorkflowStep,
  context: JsonObject,
  outputs: JsonObject,
  runtime: Runtime,
): Promise<StepResult> {
  return step.type === "loop"
    ? runLoop(step, context, outputs, runtime)
    : runCall(step, context, outputs, runtime);
}

/**
 * ステップを上から順に実行する。失敗したら残りは skipped にして終える。
 * filter が偽になったら、残りは skipped にして（失敗ではなく）終える。
 * 各ステップの生の出力は outputs に書き足し、後続のステップから引けるようにする。
 */
async function runSequence(
  steps: Step[],
  context: JsonObject,
  outputs: JsonObject,
  runtime: Runtime,
): Promise<Sequence> {
  const { redact } = runtime;
  const sequence: Sequence = { results: [] };
  function skip(step: Step, cause: SkipCause): void {
    sequence.results.push({
      id: step.id,
      type: step.type,
      status: "skipped",
      reason: describeSkip(cause),
      skip: cause,
      durationMs: 0,
    });
  }
  function fail(result: StepResult): void {
    sequence.results.push(result);
    sequence.error = { stepId: result.id, message: result.error ?? "" };
  }

  for (const step of steps) {
    if (sequence.error !== undefined) {
      skip(step, { kind: "previous-failed" });
      continue;
    }
    if (sequence.stoppedBy !== undefined) {
      skip(step, { kind: "stopped", by: sequence.stoppedBy });
      continue;
    }
    const begin = performance.now();
    try {
      if (step.if !== undefined && !evaluate(step.if, context)) {
        skip(step, { kind: "condition-false" });
        continue;
      }
      runtime.stepsRun += 1;
      if (runtime.stepsRun > MAX_STEPS_PER_RUN) {
        throw new StepError(`1 回の実行で動かせるステップは ${MAX_STEPS_PER_RUN} 個まで`, {});
      }
      if (step.type === "loop" || step.type === "workflow") {
        const result = await runComposite(step, context, outputs, runtime);
        if (result.status === "failed") {
          fail(result);
        } else {
          sequence.results.push(result);
        }
        continue;
      }
      const { input, output, stop } = await runStep(step, context, runtime);
      // 後続のステップには生の値を渡し、結果に残すものだけ伏せ字にする
      outputs[step.id] = output;
      sequence.results.push({
        id: step.id,
        type: step.type,
        status: "succeeded",
        input: redact(input),
        output: redact(output),
        durationMs: elapsed(begin),
      });
      if (stop) {
        sequence.stoppedBy = step.id;
      }
    } catch (caught) {
      fail(failedResult(step, caught, begin, redact));
    }
  }
  return sequence;
}

/**
 * ワークフローのステップを上から順に実行する。
 * 投稿や HTTP、待機、LLM をどう行うかは deps で決まる。options は結果に記録するだけ。
 */
export async function runWorkflow(
  workflow: Workflow,
  trigger: JsonObject,
  options: { mode: RunMode; source: RunSource },
  deps: EngineDeps,
): Promise<RunResult> {
  const startedAt = new Date();
  const outputs: JsonObject = {};
  const env = deps.env ?? {};
  const context = rootContext(trigger, outputs, env);
  const runtime: Runtime = {
    deps,
    redact: redactor(env),
    llmCalls: 0,
    callStack: [workflow.id],
    stepsRun: 0,
    called: new Map(),
  };
  const sequence = await runSequence(workflow.steps, context, outputs, runtime);
  // 失敗を知らせる手順。steps の出力に加えて、失敗したステップと理由（伏せ字にしたもの）を引ける。
  // ここで失敗しても実行の結果は steps の失敗のまま。ステップ数の上限で止まったときも知らせられるよう数え直す
  if (sequence.error !== undefined) {
    runtime.stepsRun = 0;
  }
  const onError =
    sequence.error !== undefined && workflow.onError !== undefined
      ? await runSequence(
          workflow.onError,
          { ...context, error: { ...sequence.error } },
          outputs,
          runtime,
        )
      : undefined;

  const run: RunResult = {
    id: crypto.randomUUID(),
    workflowId: workflow.id,
    workflowName: workflow.name,
    mode: options.mode,
    source: options.source,
    status: sequence.error === undefined ? "succeeded" : "failed",
    startedAt: startedAt.toISOString(),
    finishedAt: new Date().toISOString(),
    trigger,
    steps: sequence.results,
  };
  if (sequence.error !== undefined) {
    run.error = sequence.error;
  }
  if (sequence.stoppedBy !== undefined) {
    run.stoppedBy = sequence.stoppedBy;
  }
  if (onError !== undefined) {
    run.onError = onError.results;
  }
  return run;
}
