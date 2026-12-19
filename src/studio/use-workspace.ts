import { useState } from "react";
import type { RunResult } from "../workflow/engine.ts";
import { sampleInput } from "../workflow/trigger-input.ts";
import type { Failure, StudioApi } from "./api-client.ts";
import type { BottomTab } from "./bottom-panel.tsx";
import { useDraft } from "./draft.ts";
import { formatJson } from "./format.ts";
import type { Messages } from "./messages.ts";
import { parsePayload } from "./payload.ts";
import { useDerived } from "./use-derived.ts";
import { useRuns } from "./use-runs.ts";

export type WorkspaceProps = {
  api: StudioApi;
  t: Messages;
  /** null なら新しいワークフロー */
  id: string | null;
  source: string;
  /** 開いた時点でサーバーが返した定義のエラー（ファイル名と id の食い違いなど） */
  initialErrors: string[];
  initialRun: RunResult | null;
  readOnly: boolean;
  /** 保存できたとき（新規なら作った id へ移る） */
  onSaved: (id: string) => void;
};

function failureText(t: Messages, failure: Failure): string[] {
  return failure.errors.length > 0 ? failure.errors : [t.requestFailed(failure.status)];
}

/** 編集中の定義・テスト実行・グラフの状態をまとめて持つ */
export function useWorkspace(props: WorkspaceProps) {
  const { api, t, id, initialRun, onSaved } = props;
  const [draft, dispatch] = useDraft(props.source);
  // 定義についてサーバーが返したエラー。トリガー入力のエラーは定義の印に混ぜず payloadError に持つ
  const [serverErrors, setServerErrors] = useState<string[]>(props.initialErrors);
  const [payloadError, setPayloadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [run, setRun] = useState<RunResult | null>(initialRun);
  const { runs, refresh: refreshRuns } = useRuns(api, id);
  const [tab, setTab] = useState<BottomTab>(initialRun === null ? "input" : "result");
  const [focus, setFocus] = useState<{ line: number; nonce: number } | null>(null);
  const [payload, setPayload] = useState(function () {
    return draft.lastValid === null ? "" : formatJson(sampleInput(draft.lastValid.trigger));
  });

  const derived = useDerived(t, draft, serverErrors, run, !props.readOnly);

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
    setServerErrors([]);
    const result = await api.save(id, draft.source);
    setBusy(false);
    if (!result.ok) {
      setServerErrors(failureText(t, result));
      return;
    }
    dispatch({ type: "saved", source: draft.source });
    setNotice(t.saved);
    onSaved(result.value.id);
  }

  async function testRun(): Promise<void> {
    const input = parsePayload(payload);
    setPayloadError(input.ok ? null : t.payloadNotObject);
    if (!input.ok) {
      setTab("input");
      return;
    }
    setBusy(true);
    setServerErrors([]);
    const result = await api.testRun(id, draft.source, input.value);
    setBusy(false);
    if (!result.ok) {
      setServerErrors(failureText(t, result));
      return;
    }
    setRun(result.value);
    setTab("result");
    await refreshRuns();
  }

  const view = { ...derived, draft, notice, busy, focus };
  const panel = { run, runs, tab, payload, payloadError, setTab, setPayload, setRun };
  return { ...view, ...panel, edit, select, save, testRun };
}
