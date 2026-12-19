import { useMemo, useState } from "react";
import type { Workflow } from "../workflow/schema.ts";
import { pathOf, stepAt } from "./edit/step-paths.ts";

/** 画面で選んでいるステップ。workflow は今の定義（読めないあいだは null） */
export function useStepSelection(workflow: Workflow | null) {
  // 選んだステップは path と id で持ち、YAML の編集や undo で位置が変わったら id で追い直す
  // （path だけだと、前のステップが消えたときに別のステップを指してしまう）
  const [selection, setSelection] = useState<{ path: string; id?: string } | null>(null);
  const selected = useMemo(
    function locate() {
      if (selection === null || workflow === null || selection.id === undefined) {
        return selection?.path ?? null;
      }
      if (stepAt(workflow, selection.path)?.id === selection.id) {
        return selection.path;
      }
      return pathOf(workflow, selection.id) ?? null;
    },
    [selection, workflow],
  );

  function setSelected(path: string | null, id?: string): void {
    const known =
      id ?? (path === null || workflow === null ? undefined : stepAt(workflow, path)?.id);
    setSelection(path === null ? null : { path, id: known });
  }
  return { selected, setSelected };
}
