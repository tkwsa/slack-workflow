import type { StepType, Workflow } from "../workflow/schema.ts";
import { newStep, uniqueId } from "./edit/new-step.ts";
import { stepAt } from "./edit/step-paths.ts";
import { stepIds } from "./edit/variables.ts";
import { setStepField, setStepType } from "./edit/yaml-fields.ts";
import { duplicateStep, type Edited, insertStep, moveStep, removeStep } from "./edit/yaml-ops.ts";
import { useStepSelection } from "./use-step-selection.ts";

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
  const enabled = !readOnly && workflow !== null;
  const { selected, setSelected } = useStepSelection(workflow);

  function apply(next: string | null): void {
    if (enabled && next !== null) {
      edit(next);
    }
  }

  /** 書き換えて、操作したステップを選ぶ */
  function applyAndSelect(next: Edited | null, id: string | undefined): void {
    if (enabled && next !== null) {
      edit(next.source);
      setSelected(next.path, id);
    }
  }

  function idAt(path: string): string | undefined {
    return workflow === null ? undefined : stepAt(workflow, path)?.id;
  }

  function taken(): Set<string> {
    return workflow === null ? new Set() : stepIds(workflow);
  }

  return {
    enabled,
    selected,
    select(path: string | null) {
      setSelected(path);
    },
    /** index が列の長さを超えていれば末尾に足す */
    insert(seq: string, index: number, type: StepType) {
      const step = newStep(type, taken());
      applyAndSelect(insertStep(source, seq, index, step), String(step.id));
    },
    remove(path: string) {
      apply(removeStep(source, path));
      setSelected(null);
    },
    duplicate(path: string) {
      const ids = taken();
      const renamed: string[] = [];
      // post-2 を複製したら post-2-2 ではなく post-3 にする
      const next = duplicateStep(source, path, function rename(id) {
        const fresh = uniqueId(typeof id === "string" ? id.replace(/-\d+$/, "") : "step", ids);
        ids.add(fresh);
        renamed.push(fresh);
        return fresh;
      });
      applyAndSelect(next, renamed[0]);
    },
    /** 同じ列の中で移す。toIndex は移したあとの位置 */
    move(path: string, toIndex: number) {
      applyAndSelect(moveStep(source, path, toIndex), idAt(path));
    },
    setField(path: string, key: string, value: unknown) {
      apply(setStepField(source, path, key, value));
    },
    /** 種類を変える。id と if は残し、ほかの項目は新しい種類の既定値にする */
    changeType(path: string, type: StepType) {
      const ids = taken();
      ids.delete(String(idAt(path)));
      const { id: _id, ...fields } = newStep(type, ids);
      apply(setStepType(source, path, fields));
    },
  };
}

export type GuiEdit = ReturnType<typeof useGuiEdit>;
