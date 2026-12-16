import type { JsonObject, JsonValue, LeafStep } from "../schema.ts";
import { render } from "../template.ts";
import type { EngineDeps } from "./deps.ts";
import { StepError, type StepOutcome } from "./runtime.ts";

const DEFAULT_HTTP_TIMEOUT_MS = 10_000;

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

type HttpStep = Extract<LeafStep, { type: "http" }>;

export async function runHttp(
  step: HttpStep,
  context: JsonObject,
  deps: EngineDeps,
): Promise<StepOutcome> {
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
