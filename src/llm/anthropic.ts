import Anthropic from "@anthropic-ai/sdk";
import type { LlmClient, LlmRequest, LlmResponse } from "../workflow/engine.ts";

const FALLBACK_BETA = "server-side-fallback-2026-07-01";

function describeError(error: unknown): string {
  if (error instanceof Anthropic.AuthenticationError) {
    return "Claude API の認証に失敗した（ant auth login か ANTHROPIC_API_KEY を確かめる）";
  }
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return "Claude API が時間内に返らなかった";
  }
  if (error instanceof Anthropic.RateLimitError) {
    return "Claude API のレート制限に当たった";
  }
  if (error instanceof Anthropic.APIError) {
    return `Claude API ${error.status}: ${error.message}`;
  }
  return (error as Error).message;
}

/**
 * Claude API（Messages API）で llm ステップを動かす。
 * 認証情報は SDK が環境から探す（ANTHROPIC_API_KEY か `ant auth login` のプロファイル）。
 * 安全上の理由で断られたときは、サーバー側の既定のフォールバック先で続けさせる。
 */
export function createAnthropicLlm(client: Anthropic = new Anthropic()): LlmClient {
  return {
    async complete(request: LlmRequest): Promise<LlmResponse> {
      try {
        const message = await client.beta.messages.create(
          {
            model: request.model,
            max_tokens: request.maxTokens,
            ...(request.system === undefined ? {} : { system: request.system }),
            ...(request.effort === undefined ? {} : { output_config: { effort: request.effort } }),
            messages: [{ role: "user", content: request.prompt }],
            betas: [FALLBACK_BETA],
            fallbacks: "default",
          },
          { timeout: request.timeoutMs, maxRetries: request.maxRetries },
        );
        const text = message.content
          .flatMap(function (block) {
            return block.type === "text" ? [block.text] : [];
          })
          .join("");
        return {
          text,
          model: message.model,
          stopReason: message.stop_reason,
          usage: {
            inputTokens: message.usage.input_tokens,
            outputTokens: message.usage.output_tokens,
          },
        };
      } catch (error) {
        throw new Error(describeError(error));
      }
    },
  };
}
