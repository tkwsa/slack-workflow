import { setDiagnostics } from "@codemirror/lint";
import { Compartment, EditorState, Transaction } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { useEffect, useRef } from "react";
import type { Diagnostic } from "./diagnostics.ts";
import { editorExtensions, lineAt } from "./editor-setup.ts";

type Props = {
  value: string;
  onChange: (source: string) => void;
  readOnly: boolean;
  diagnostics: Diagnostic[];
  /** この行へカーソルを移して見せる。nonce が変わるたびに動く（同じ行をもう一度押したときも） */
  focus: { line: number; nonce: number } | null;
};

/** YAML のエディタ。文書は value に合わせ、打った内容は onChange で返す */
export function YamlEditor({ value, onChange, readOnly, diagnostics, focus }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const editable = useRef(new Compartment());
  const changed = useRef(onChange);
  changed.current = onChange;

  useEffect(function mountEditor() {
    // 最初の文書は作るときに入れる（後から差し込むと undo の 1 回目で空になる）
    const state = EditorState.create({
      doc: value,
      extensions: [
        editable.current.of([]),
        editorExtensions(function (source) {
          changed.current(source);
        }),
      ],
    });
    view.current = new EditorView({ state, parent: host.current ?? undefined });
    return function unmountEditor() {
      view.current?.destroy();
      view.current = null;
    };
  }, []);

  useEffect(
    function syncValue() {
      const current = view.current;
      if (current !== null && current.state.doc.toString() !== value) {
        current.dispatch({
          changes: { from: 0, to: current.state.doc.length, insert: value },
          annotations: Transaction.addToHistory.of(false),
        });
      }
    },
    [value],
  );

  useEffect(
    function syncReadOnly() {
      view.current?.dispatch({
        effects: editable.current.reconfigure([
          EditorState.readOnly.of(readOnly),
          EditorView.editable.of(!readOnly),
        ]),
      });
    },
    [readOnly],
  );

  useEffect(
    function showDiagnostics() {
      const current = view.current;
      if (current === null) {
        return;
      }
      const marks = diagnostics.map(function ({ line, message }) {
        const { from, to } = lineAt(current.state.doc, line);
        return { from, to, severity: "error" as const, message };
      });
      current.dispatch(setDiagnostics(current.state, marks));
    },
    [diagnostics],
  );

  useEffect(
    function moveToLine() {
      const current = view.current;
      if (current === null || focus === null) {
        return;
      }
      const { from } = lineAt(current.state.doc, focus.line);
      current.dispatch({
        selection: { anchor: from },
        effects: EditorView.scrollIntoView(from, { y: "center" }),
      });
      current.focus();
    },
    [focus],
  );

  return <div className="yaml-editor" ref={host} />;
}
