import type { EngineDeps, SlackMessage } from "../src/workflow/engine.ts";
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

/** 定義を読み、不正なら例外にする */
export const loadWorkflow = (source: string): Workflow => {
  const result = parseWorkflow(source);
  if (!result.ok) throw new Error(result.errors.join(", "));
  return result.workflow;
};

/** steps だけを書いて、コマンドで起動するワークフローとして読む */
export const parseSteps = (steps: string): ParseResult =>
  parseWorkflow(`id: wf
name: wf
trigger:
  type: command
  command: /wf
steps:
${steps}`);
