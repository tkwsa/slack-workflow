import { evaluate } from "./condition.ts";
import {
  type BasicStep,
  type JsonObject,
  type JsonValue,
  type LlmEffort,
  type LoopStep,
  MAX_LOOP_ITEMS,
  type Step,
  type StepType,
  type Workflow,
} from "./schema.ts";
import { lookup, render, resolve } from "./template.ts";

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

const realSleep: Sleep = (ms) =>
  new Promise((done) => {
    setTimeout(() => done({}), ms);
  });

/** 待たずに終える。テスト実行で使う */
export const dryRunSleep: Sleep = async () => ({ dryRun: true });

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
};

/** skipped になった理由。画面はこれを各言語の文に直す */
export type SkipCause =
  { kind: "previous-failed" } | { kind: "stopped"; by: string } | { kind: "condition-false" };

const describeSkip = (cause: SkipCause): string => {
  switch (cause.kind) {
    case "previous-failed":
      return "前のステップが失敗した";
    case "stopped":
      return `${cause.by} で止まった`;
    case "condition-false":
      return "if の条件を満たさない";
  }
};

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
};

/** stop が true なら、残りのステップを飛ばして（失敗ではなく）終える */
type StepOutcome = { input: JsonObject; output: JsonValue; stop?: true };

const DEFAULT_HTTP_TIMEOUT_MS = 10_000;
const DEFAULT_LLM_MAX_CALLS_PER_RUN = 20;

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

const readBody = async (response: Response): Promise<JsonValue> => {
  const text = await response.text();
  if (!(response.headers.get("content-type") ?? "").includes("json")) return text;
  try {
    return JSON.parse(text) as JsonValue;
  } catch {
    return text;
  }
};

const SECRET_MASK = "***";

/** 形を変えずに文字列だけ置き換えるので、型はそのまま返す */
type Redact = <T extends JsonValue>(value: T) => T;

/**
 * env の値を、実行結果（画面とログに出る）で伏せ字にする。
 * url / json フィルタでエスケープされた形も伏せる。短い値は誤爆が多いので対象にしない。
 */
const redactor = (env: Record<string, string>): Redact => {
  const secrets = [
    ...new Set(
      Object.values(env)
        .filter((value) => value.length >= 4)
        .flatMap((value) => [value, encodeURIComponent(value), JSON.stringify(value).slice(1, -1)]),
    ),
  ].sort((a, b) => b.length - a.length); // 包含関係があっても一部が残らないよう、長い順
  const redactText = (text: string): string =>
    secrets.reduce((masked, secret) => masked.replaceAll(secret, SECRET_MASK), text);
  const redactValue = (value: JsonValue): JsonValue => {
    if (typeof value === "string") return redactText(value);
    if (Array.isArray(value)) return value.map(redactValue);
    if (value !== null && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, redactValue(item)]),
      );
    }
    return value;
  };
  return <T extends JsonValue>(value: T): T => redactValue(value) as T;
};

const stringOrUndefined = (value: JsonValue | undefined): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

type Runtime = {
  deps: EngineDeps;
  redact: Redact;
  /** この実行で llm を呼んだ回数 */
  llmCalls: number;
};

const runStep = async (
  step: BasicStep,
  context: JsonObject,
  runtime: Runtime,
): Promise<StepOutcome> => {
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
      if (body !== undefined) input.body = body;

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
      if (threadTs !== undefined) input.threadTs = threadTs;

      if (channel === undefined || channel === "") {
        throw new StepError("投稿先チャンネルが決まらない（channel を指定する）", input);
      }
      if (deps.slack === null) {
        throw new StepError("Slack が未設定（SLACK_BOT_TOKEN / SLACK_APP_TOKEN）", input);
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
      if (step.system !== undefined) request.system = render(step.system, context);
      if (step.effort !== undefined) request.effort = step.effort;
      const input: JsonObject = { ...request };
      if (deps.llm === undefined) throw new StepError("LLM が未設定", input);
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
};

type Sequence = {
  results: StepResult[];
  error?: RunResult["error"];
  /** filter で止まったステップ */
  stoppedBy?: string;
};

const elapsed = (begin: number): number => Math.round(performance.now() - begin);

const failedResult = (step: Step, caught: unknown, begin: number, redact: Redact): StepResult => {
  const result: StepResult = {
    id: step.id,
    type: step.type,
    status: "failed",
    error: redact((caught as Error).message),
    durationMs: elapsed(begin),
  };
  if (caught instanceof StepError) {
    result.input = redact(caught.input);
    if (caught.output !== undefined) result.output = redact(caught.output);
  }
  return result;
};

/**
 * loop: 要素ごとに中のステップを順に実行する。中で filter が止めた要素は出力から外す。
 * どれかの要素で失敗したら、その時点で loop ごと失敗にする。
 */
const runLoop = async (
  step: LoopStep,
  context: JsonObject,
  outputs: JsonObject,
  runtime: Runtime,
): Promise<StepResult> => {
  const begin = performance.now();
  const items = resolve(step.items, context);
  const input: JsonObject = { items };
  const fail = (message: string): StepResult =>
    failedResult(step, new StepError(message, input), begin, runtime.redact);
  if (!Array.isArray(items)) return fail("items が配列にならない");
  if (items.length > MAX_LOOP_ITEMS) {
    return fail(`items が ${MAX_LOOP_ITEMS} 件を超える（${items.length} 件）`);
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
          step.steps.map((inner) => [inner.id, iterationOutputs[inner.id] ?? null]),
        ),
      );
    }
  }
  outputs[step.id] = output;
  return {
    id: step.id,
    type: step.type,
    status: "succeeded",
    input: runtime.redact(input),
    output: runtime.redact(output),
    durationMs: elapsed(begin),
    iterations,
  };
};

/**
 * ステップを上から順に実行する。失敗したら残りは skipped にして終える。
 * filter が偽になったら、残りは skipped にして（失敗ではなく）終える。
 * 各ステップの生の出力は outputs に書き足し、後続のステップから引けるようにする。
 */
const runSequence = async (
  steps: Step[],
  context: JsonObject,
  outputs: JsonObject,
  runtime: Runtime,
): Promise<Sequence> => {
  const { redact } = runtime;
  const sequence: Sequence = { results: [] };
  const skip = (step: Step, cause: SkipCause): void => {
    sequence.results.push({
      id: step.id,
      type: step.type,
      status: "skipped",
      reason: describeSkip(cause),
      skip: cause,
      durationMs: 0,
    });
  };
  const fail = (result: StepResult): void => {
    sequence.results.push(result);
    sequence.error = { stepId: result.id, message: result.error ?? "" };
  };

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
      if (step.type === "loop") {
        const result = await runLoop(step, context, outputs, runtime);
        if (result.status === "failed") fail(result);
        else sequence.results.push(result);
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
      if (stop) sequence.stoppedBy = step.id;
    } catch (caught) {
      fail(failedResult(step, caught, begin, redact));
    }
  }
  return sequence;
};

/**
 * ワークフローのステップを上から順に実行する。
 * 投稿や HTTP、待機、LLM をどう行うかは deps で決まる。options は結果に記録するだけ。
 */
export const runWorkflow = async (
  workflow: Workflow,
  trigger: JsonObject,
  options: { mode: RunMode; source: RunSource },
  deps: EngineDeps,
): Promise<RunResult> => {
  const startedAt = new Date();
  const outputs: JsonObject = {};
  const env = deps.env ?? {};
  const context: JsonObject = { trigger, steps: outputs, env };
  const sequence = await runSequence(workflow.steps, context, outputs, {
    deps,
    redact: redactor(env),
    llmCalls: 0,
  });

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
  if (sequence.error !== undefined) run.error = sequence.error;
  if (sequence.stoppedBy !== undefined) run.stoppedBy = sequence.stoppedBy;
  return run;
};
