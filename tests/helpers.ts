import type {
  EngineDeps,
  LlmClient,
  LlmRequest,
  LlmResponse,
  SlackMessage,
} from "../src/workflow/engine.ts";
import { type ParseResult, parseWorkflow, type Workflow } from "../src/workflow/schema.ts";

export type FakeRequest = { url: string; method: string; body: string | undefined };

/** 実際には通信しない fetch と Slack を用意する */
export const fakeDeps = (
  respond: (request: FakeRequest) => Response = () => Response.json({ ok: true }),
): EngineDeps & { requests: FakeRequest[]; posted: SlackMessage[] } => {
  const requests: FakeRequest[] = [];
  const posted: SlackMessage[] = [];
  const fakeFetch = async (input: string | URL | Request, init?: RequestInit) => {
    const request: FakeRequest = {
      url: String(input),
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? init.body : undefined,
    };
    requests.push(request);
    return respond(request);
  };
  return {
    requests,
    posted,
    fetch: fakeFetch as typeof fetch,
    slack: {
      async postMessage(message) {
        posted.push(message);
        return { channel: message.channel, ts: "1700000000.000100" };
      },
    },
  };
};

/** 受けた依頼を記録し、決まった stop_reason で返す LLM。text は既定で prompt をそのまま返す */
export const fakeLlm = (
  stopReason = "end_turn",
  text: (request: LlmRequest) => string = (request) => request.prompt,
): LlmClient & { requests: LlmRequest[] } => {
  const requests: LlmRequest[] = [];
  return {
    requests,
    async complete(request): Promise<LlmResponse> {
      requests.push(request);
      return {
        text: text(request),
        model: request.model,
        stopReason,
        usage: { inputTokens: 1, outputTokens: 1 },
      };
    },
  };
};

/** 定義を読み、不正なら例外にする */
export const loadWorkflow = (source: string): Workflow => {
  const result = parseWorkflow(source);
  if (!result.ok) {
    throw new Error(result.errors.join(", "));
  }
  return result.workflow;
};

/** steps だけを書いて、コマンドで起動するワークフローとして読む */
export const parseSteps = (steps: string, id = "wf"): ParseResult =>
  parseWorkflow(`id: ${id}
name: ${id}
trigger:
  type: command
  command: /${id}
steps:
${steps}`);

/** steps だけを書いて読み、不正なら例外にする */
export const load = (steps: string, id = "wf"): Workflow => {
  const result = parseSteps(steps, id);
  if (!result.ok) {
    throw new Error(result.errors.join(", "));
  }
  return result.workflow;
};

/** steps だけを書いて読み、不正ならそのエラー（正しければ空） */
export const errorsOf = (steps: string): string[] => {
  const result = parseSteps(steps);
  return result.ok ? [] : result.errors;
};
