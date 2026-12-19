import type { StudioState, WorkflowSummary } from "../ui/api.ts";
import type { RunResult } from "../workflow/engine.ts";
import type { JsonObject } from "../workflow/schema.ts";
import type { WorkflowEntry } from "../workflow/store.ts";

export type { StudioState, WorkflowSummary };

/** 失敗したときの中身。errors は定義の検証エラーなど、画面にそのまま出す文 */
export type Failure = { ok: false; status: number; errors: string[] };
export type Result<T> = { ok: true; value: T } | Failure;

type Fetch = (request: Request) => Response | Promise<Response>;

/** Studio が使う API。fetch を差し替えると、デモのようにブラウザの中のサーバーへ送れる */
export type StudioApi = ReturnType<typeof createApiClient>;

export function createApiClient(send: Fetch, base = "/api") {
  async function call<T>(method: string, path: string, body?: object): Promise<Result<T>> {
    const init: RequestInit = { method };
    if (body !== undefined) {
      init.headers = { "content-type": "application/json" };
      init.body = JSON.stringify(body);
    }
    let response: Response;
    try {
      response = await send(new Request(new URL(`${base}${path}`, location.origin), init));
    } catch {
      // サーバーが止まっている・再起動中など。status 0 で失敗として返し、画面を止めない
      return { ok: false, status: 0, errors: [] };
    }
    const json = (await response.json().catch(function () {
      return null;
    })) as (T & { errors?: string[] }) | null;
    if (response.ok && json !== null) {
      return { ok: true, value: json };
    }
    return { ok: false, status: response.status, errors: json?.errors ?? [] };
  }

  return {
    state() {
      return call<StudioState>("GET", "/state");
    },
    workflows() {
      return call<WorkflowSummary[]>("GET", "/workflows");
    },
    workflow(id: string) {
      return call<WorkflowEntry>("GET", `/workflows/${encodeURIComponent(id)}`);
    },
    /** id が null なら新しく作る */
    save(id: string | null, source: string) {
      return id === null
        ? call<{ id: string }>("POST", "/workflows", { source })
        : call<{ id: string }>("PUT", `/workflows/${encodeURIComponent(id)}`, { source });
    },
    testRun(id: string | null, source: string, payload: JsonObject | null) {
      return call<RunResult>("POST", "/test", { id, source, payload });
    },
    runs(workflowId?: string) {
      const query = workflowId === undefined ? "" : `?workflow=${encodeURIComponent(workflowId)}`;
      return call<RunResult[]>("GET", `/runs${query}`);
    },
    run(id: string) {
      return call<RunResult>("GET", `/runs/${encodeURIComponent(id)}`);
    },
  };
}
