import { Compartment, EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { type RefObject, useEffect, useRef } from "react";
import type { Diagnostic } from "./diagnostics.ts";
import {
  commandsFor,
  type EditorCommands,
  moveToLine,
  replaceDoc,
  showDiagnostics,
} from "./editor-actions.ts";
import { editorExtensions } from "./editor-setup.ts";

type Props = {
  value: string;
  onChange: (source: string) => void;
  readOnly: boolean;
  diagnostics: Diagnostic[];
  /** この行へカーソルを移して見せる。nonce が変わるたびに動く（同じ行をもう一度押したときも） */
  focus: { line: number; nonce: number } | null;
  /** 画面のボタンから undo / redo するための口 */
  commands: RefObject<EditorCommands | null>;
};

/** YAML のエディタ。文書は value に合わせ、打った内容は onChange で返す */
export function YamlEditor({ value, onChange, readOnly, diagnostics, focus, commands }: Props) {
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
    const created = new EditorView({ state, parent: host.current ?? undefined });
    view.current = created;
    commands.current = commandsFor(created);
    return function unmountEditor() {
      created.destroy();
      view.current = null;
      commands.current = null;
    };
  }, []);

  useEffect(
    function syncValue() {
      if (view.current !== null) {
        replaceDoc(view.current, value);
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
    function markErrors() {
      if (view.current !== null) {
        showDiagnostics(view.current, diagnostics);
      }
    },
    [diagnostics],
  );

  useEffect(
    function moveToFocus() {
      if (view.current !== null && focus !== null) {
        moveToLine(view.current, focus.line);
      }
    },
    [focus],
  );

  return <div className="yaml-editor" ref={host} />;
}
