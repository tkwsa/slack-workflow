import { useMemo } from "react";
import type { RunResult } from "../workflow/engine.ts";
import { toDiagnostics } from "./diagnostics.ts";
import type { Draft } from "./draft.ts";
import { buildGraph } from "./graph-model.ts";
import type { Messages } from "./messages.ts";
import { type NodeStatus, runStatuses } from "./run-status.ts";
import { yamlLines } from "./yaml-lines.ts";

const NO_STATUSES = new Map<string, NodeStatus>();

/** 編集中の定義から決まるもの（行の対応・エディタの印・グラフ・実行の状態） */
export function useDerived(
  t: Messages,
  draft: Draft,
  serverErrors: string[],
  run: RunResult | null,
) {
  const lines = useMemo(
    function findLines() {
      return yamlLines(draft.source);
    },
    [draft.source],
  );
  const errors = draft.parsed.ok ? serverErrors : draft.parsed.errors;
  const diagnostics = useMemo(
    function mark() {
      return toDiagnostics(lines, errors);
    },
    [lines, errors],
  );
  const graph = useMemo(
    function layout() {
      return draft.lastValid === null ? null : buildGraph(t, draft.lastValid);
    },
    [t, draft.lastValid],
  );
  const statuses = useMemo(
    function overlay() {
      return run === null || draft.lastValid === null
        ? NO_STATUSES
        : runStatuses(draft.lastValid, run);
    },
    [run, draft.lastValid],
  );
  return { lines, errors, diagnostics, graph, statuses };
}
