import { randomUUID } from "node:crypto";
import type { JsonObject, JsonValue, Step, StepType, Workflow } from "./schema.ts";
import { lookup, render } from "./template.ts";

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

export type EngineDeps = {
  /** Slack 未設定なら null。そのとき slack.post は失敗する */
  slack: SlackPoster | null;
  fetch: typeof fetch;
  httpTimeoutMs?: number;
  /** テンプレートから `{{ env.NAME }}` で引ける値。実行結果には伏せ字で残す */
  env?: Record<string, string>;
};

export type StepResult = {
  id: string;
  type: StepType;
  status: StepStatus;
  input?: JsonObject;
  output?: JsonValue;
  error?: string;
  durationMs: number;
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
};

type StepOutcome = { input: JsonObject; output: JsonValue };

const DEFAULT_HTTP_TIMEOUT_MS = 10_000;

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

const runStep = async (step: Step, context: JsonObject, deps: EngineDeps): Promise<StepOutcome> => {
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
  }
};

/**
 * ワークフローのステップを上から順に実行する。
 * あるステップが失敗したら、残りは skipped にして終える。
 * 投稿や HTTP をどう行うかは deps で決まる。options は結果に記録するだけ。
 */
export const runWorkflow = async (
  workflow: Workflow,
  trigger: JsonObject,
  options: { mode: RunMode; source: RunSource },
  deps: EngineDeps,
): Promise<RunResult> => {
  const startedAt = new Date();
  const stepOutputs: JsonObject = {};
  const env = deps.env ?? {};
  const context: JsonObject = { trigger, steps: stepOutputs, env };
  const redact = redactor(env);
  const results: StepResult[] = [];
  let error: RunResult["error"];

  for (const step of workflow.steps) {
    if (error !== undefined) {
      results.push({ id: step.id, type: step.type, status: "skipped", durationMs: 0 });
      continue;
    }
    const begin = performance.now();
    try {
      const { input, output } = await runStep(step, context, deps);
      // 後続のステップには生の値を渡し、結果に残すものだけ伏せ字にする
      stepOutputs[step.id] = output;
      results.push({
        id: step.id,
        type: step.type,
        status: "succeeded",
        input: redact(input),
        output: redact(output),
        durationMs: Math.round(performance.now() - begin),
      });
    } catch (caught) {
      error = { stepId: step.id, message: redact((caught as Error).message) };
      const result: StepResult = {
        id: step.id,
        type: step.type,
        status: "failed",
        error: error.message,
        durationMs: Math.round(performance.now() - begin),
      };
      if (caught instanceof StepError) {
        result.input = redact(caught.input);
        if (caught.output !== undefined) result.output = redact(caught.output);
      }
      results.push(result);
    }
  }

  const run: RunResult = {
    id: randomUUID(),
    workflowId: workflow.id,
    workflowName: workflow.name,
    mode: options.mode,
    source: options.source,
    status: error === undefined ? "succeeded" : "failed",
    startedAt: startedAt.toISOString(),
    finishedAt: new Date().toISOString(),
    trigger,
    steps: results,
  };
  if (error !== undefined) run.error = error;
  return run;
};
