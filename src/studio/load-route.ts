import type { RunResult } from "../workflow/engine.ts";
import type { StudioApi } from "./api-client.ts";
import type { Messages } from "./messages.ts";
import type { Route } from "./route.ts";

export type OpenRoute = Extract<Route, { kind: "new" | "workflow" | "run" }>;

/** 場所を開いた結果。定義が無い実行（保存前の定義で試した、名前を変えた）は結果だけを出す */
export type Opened =
  | {
      kind: "workspace";
      id: string | null;
      source: string;
      errors: string[];
      run: RunResult | null;
    }
  | { kind: "run"; run: RunResult }
  | { kind: "missing" };

/** 開く定義（実行の場所なら、その実行のワークフローと結果）を読む */
export async function loadRoute(api: StudioApi, t: Messages, route: OpenRoute): Promise<Opened> {
  if (route.kind === "new") {
    return { kind: "workspace", id: null, source: t.newWorkflowSource, errors: [], run: null };
  }
  const run = route.kind === "run" ? await api.run(route.id) : null;
  if (run !== null && !run.ok) {
    return { kind: "missing" };
  }
  const id = run === null ? route.id : run.value.workflowId;
  const entry = await api.workflow(id);
  if (!entry.ok) {
    return run === null ? { kind: "missing" } : { kind: "run", run: run.value };
  }
  // ファイル名と id の食い違いなど、サーバーでしか分からないエラーは開いた時点で出す
  const errors = entry.value.ok ? [] : entry.value.errors;
  return { kind: "workspace", id, source: entry.value.source, errors, run: run?.value ?? null };
}
