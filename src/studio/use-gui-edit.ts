import { useState } from "react";
import type { StepType, Workflow } from "../workflow/schema.ts";
import { newStep, uniqueId } from "./edit/step-catalog.ts";
import { stepIds } from "./edit/variables.ts";
import { splitPath } from "./edit/yaml-document.ts";
import { rawStep, seqLength, setStepField } from "./edit/yaml-fields.ts";
import { duplicateStep, insertStep, moveStep, removeStep } from "./edit/yaml-ops.ts";

type Options = {
  source: string;
  /** 今の定義。読めないあいだは null（画面からの操作を止める） */
  workflow: Workflow | null;
  readOnly: boolean;
  edit: (source: string) => void;
};

/**
 * グラフとフォームからの編集。どの操作も YAML を書き換えて edit に渡すだけにし、
 * 定義の正は YAML のまま保つ（GUI 用の状態を別に持たない）
 */
export function useGuiEdit({ source, workflow, readOnly, edit }: Options) {
  const [selected, setSelected] = useState<string | null>(null);
  const enabled = !readOnly && workflow !== null;

  function apply(next: string | null, select?: string | null): void {
    if (!enabled || next === null) {
      return;
    }
    edit(next);
    if (select !== undefined) {
      setSelected(select);
    }
  }

  function taken(): Set<string> {
    return workflow === null ? new Set() : stepIds(workflow);
  }

  return {
    enabled,
    selected,
    select: setSelected,
    /** index が列の長さを超えていれば末尾に足す */
    insert(seq: string, index: number, type: StepType) {
      const at = Math.min(index, seqLength(source, seq));
      apply(insertStep(source, seq, at, newStep(type, taken())), `${seq}.${at}`);
    },
    remove(path: string) {
      apply(removeStep(source, path), null);
    },
    duplicate(path: string) {
      const id = rawStep(source, path)?.id;
      // post-2 を複製したら post-2-2 ではなく post-3 にする
      const base = typeof id === "string" ? id.replace(/-\d+$/, "") : "step";
      const copy = uniqueId(base, taken());
      const { seq, index } = splitPath(path);
      apply(duplicateStep(source, path, copy), `${seq}.${index + 1}`);
    },
    /** toIndex は移す前の列での位置（同じ列で後ろへ移すなら、移したあとは 1 つ手前になる） */
    move(path: string, toSeq: string, toIndex: number) {
      const { seq, index } = splitPath(path);
      const landed = seq === toSeq && index < toIndex ? toIndex - 1 : toIndex;
      apply(moveStep(source, path, toSeq, toIndex), `${toSeq}.${landed}`);
    },
    setField(path: string, key: string, value: unknown) {
      apply(setStepField(source, path, key, value));
    },
    /** 種類を変える。id と if は残し、ほかの項目は新しい種類の既定値にする */
    changeType(path: string, type: StepType) {
      const raw = rawStep(source, path);
      const { seq, index } = splitPath(path);
      const removed = raw === null ? null : removeStep(source, path);
      const ids = taken();
      ids.delete(String(raw?.id));
      const step = {
        ...newStep(type, ids),
        id: raw?.id,
        ...(raw?.if === undefined ? {} : { if: raw.if }),
      };
      apply(removed === null ? null : insertStep(removed, seq, index, step), path);
    },
  };
}

export type GuiEdit = ReturnType<typeof useGuiEdit>;
