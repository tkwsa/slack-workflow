import { useEffect, useState } from "react";
import type { RunResult } from "../workflow/engine.ts";
import { sampleInput } from "../workflow/trigger-input.ts";
import type { StudioApi } from "./api-client.ts";
import type { BottomTab } from "./bottom-panel.tsx";
import { useDraft } from "./draft.ts";
import { formatJson } from "./format.ts";
import type { Messages } from "./messages.ts";
import { parsePayload } from "./payload.ts";
import { useDerived } from "./use-derived.ts";

export type WorkspaceProps = {
  api: StudioApi;
  t: Messages;
  /** null なら新しいワークフロー */
  id: string | null;
  source: string;
  initialRun: RunResult | null;
  /** 保存できたとき（新規なら作った id へ移る）と、実行の一覧が変わったとき */
  onSaved: (id: string) => void;
};

/** 編集中の定義・テスト実行・グラフの状態をまとめて持つ */
export function useWorkspace({ api, t, id, source, initialRun, onSaved }: WorkspaceProps) {
  const [draft, dispatch] = useDraft(source);
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [run, setRun] = useState<RunResult | null>(initialRun);
  const [runs, setRuns] = useState<RunResult[]>([]);
  const [tab, setTab] = useState<BottomTab>(initialRun === null ? "input" : "result");
  const [focus, setFocus] = useState<{ line: number; nonce: number } | null>(null);
  const [payload, setPayload] = useState(function () {
    return draft.lastValid === null ? "" : formatJson(sampleInput(draft.lastValid.trigger));
  });

  async function refreshRuns(): Promise<void> {
    if (id !== null) {
      const result = await api.runs(id);
      setRuns(result.ok ? result.value : []);
    }
  }
  useEffect(function loadRuns() {
    void refreshRuns();
  }, []);

  const derived = useDerived(t, draft, serverErrors, run);

  function edit(next: string): void {
    dispatch({ type: "edit", source: next });
    setServerErrors([]);
    setNotice(null);
  }

  function select(path: string): void {
    const line = derived.lines.get(path);
    if (line !== undefined) {
      setFocus({ line, nonce: Date.now() });
    }
  }

  async function save(): Promise<void> {
    setBusy(true);
    const result = await api.save(id, draft.source);
    setBusy(false);
    if (!result.ok) {
      setServerErrors(result.errors.length > 0 ? result.errors : [t.requestFailed(result.status)]);
      return;
    }
    dispatch({ type: "saved", source: draft.source });
    setNotice(t.saved);
    onSaved(result.value.id);
  }

  async function testRun(): Promise<void> {
    const input = parsePayload(payload);
    if (!input.ok) {
      setServerErrors([t.payloadNotObject]);
      setTab("input");
      return;
    }
    setBusy(true);
    const result = await api.testRun(id, draft.source, input.value);
    setBusy(false);
    if (!result.ok) {
      setServerErrors(result.errors.length > 0 ? result.errors : [t.requestFailed(result.status)]);
      return;
    }
    setRun(result.value);
    setTab("result");
    await refreshRuns();
  }

  const view = { ...derived, draft, notice, busy, focus };
  const panel = { run, runs, tab, payload, setTab, setPayload, setRun };
  return { ...view, ...panel, edit, select, save, testRun };
}
