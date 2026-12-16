import type { LlmEffort, Workflow } from "../schema.ts";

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

export const realSleep: Sleep = function (ms) {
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
