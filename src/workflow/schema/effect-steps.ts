import * as z from "zod";
import { stepBase } from "./step-base.ts";

const MAX_WAIT_SECONDS = 3600;
const MAX_LLM_TOKENS = 16_000;
const MAX_LLM_TIMEOUT_SECONDS = 600;
const MAX_LLM_RETRIES = 5;
export const DEFAULT_LLM_MODEL = "claude-opus-5-5";

// 外に作用するステップ（送る・待つ・LLM に頼む）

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

export const waitStepSchema = z.object({
  ...stepBase,
  type: z.literal("wait"),
  seconds: z.number().positive().max(MAX_WAIT_SECONDS),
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
