import { isolateHistory, redo, undo } from "@codemirror/commands";
import { setDiagnostics } from "@codemirror/lint";
import { EditorView } from "@codemirror/view";
import type { Diagnostic } from "./diagnostics.ts";
import { lineAt } from "./editor-setup.ts";

/** 外から呼べるエディタの操作（画面のボタンから undo / redo する） */
export type EditorCommands = { undo: () => void; redo: () => void };

export function commandsFor(view: EditorView): EditorCommands {
  return {
    undo() {
      undo(view);
    },
    redo() {
      redo(view);
    },
  };
}

/**
 * 文書を value に変える。変わった所だけを差し替えて undo 履歴に積む
 * （画面の操作もエディタの undo で戻せるように。カーソルも変わっていない所では動かない）。
 * 続けて操作しても 1 回ずつ戻せるよう、前後の入力と 1 つの履歴にまとめない
 */
export function replaceDoc(view: EditorView, value: string): void {
  const current = view.state.doc.toString();
  if (current === value) {
    return;
  }
  let start = 0;
  while (start < current.length && start < value.length && current[start] === value[start]) {
    start++;
  }
  let end = 0;
  while (
    end < current.length - start &&
    end < value.length - start &&
    current[current.length - 1 - end] === value[value.length - 1 - end]
  ) {
    end++;
  }
  view.dispatch({
    changes: {
      from: start,
      to: current.length - end,
      insert: value.slice(start, value.length - end),
    },
    annotations: isolateHistory.of("full"),
  });
}

export function showDiagnostics(view: EditorView, diagnostics: Diagnostic[]): void {
  const marks = diagnostics.map(function ({ line, message }) {
    const { from, to } = lineAt(view.state.doc, line);
    return { from, to, severity: "error" as const, message };
  });
  view.dispatch(setDiagnostics(view.state, marks));
}

export function moveToLine(view: EditorView, line: number): void {
  const { from } = lineAt(view.state.doc, line);
  view.dispatch({
    selection: { anchor: from },
    effects: EditorView.scrollIntoView(from, { y: "center" }),
  });
  view.focus();
}
