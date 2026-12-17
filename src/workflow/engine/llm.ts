import type { JsonObject, LeafStep } from "../schema.ts";
import { render } from "../template.ts";
import type { LlmRequest, LlmResponse } from "./deps.ts";
import { type Runtime, StepError, type StepOutcome } from "./runtime.ts";

const DEFAULT_LLM_MAX_CALLS_PER_RUN = 20;

type LlmStep = Extract<LeafStep, { type: "llm" }>;

export async function runLlm(
  step: LlmStep,
  context: JsonObject,
  runtime: Runtime,
): Promise<StepOutcome> {
  const { deps } = runtime;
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
