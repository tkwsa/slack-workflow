import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { yaml } from "@codemirror/lang-yaml";
import { HighlightStyle, indentOnInput, syntaxHighlighting } from "@codemirror/language";
import { lintGutter } from "@codemirror/lint";
import type { Extension, Line, Text } from "@codemirror/state";
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";

function color(token: string): string {
  return `var(--wanoiro-${token})`;
}

// 色は wanoiro のテーマのトークンで塗る（ライト / ダークは CSS 側で切り替わる）
const HIGHLIGHT = HighlightStyle.define([
  { tag: [tags.propertyName, tags.definition(tags.propertyName)], color: color("keyword") },
  { tag: [tags.string, tags.special(tags.string)], color: color("string") },
  { tag: [tags.number, tags.bool, tags.null], color: color("number") },
  { tag: [tags.comment, tags.lineComment], color: color("comment"), fontStyle: "italic" },
  { tag: [tags.meta, tags.typeName, tags.labelName], color: color("type") },
  { tag: [tags.punctuation, tags.separator], color: color("muted") },
]);

const THEME = EditorView.theme({
  "&": { height: "100%", fontSize: "13px", color: color("foreground") },
  ".cm-scroller": { fontFamily: "ui-monospace, monospace", lineHeight: "1.55" },
  ".cm-content": { caretColor: color("accent") },
  ".cm-gutters": {
    background: color("background"),
    color: color("muted"),
    borderRight: `1px solid ${color("border")}`,
  },
  ".cm-activeLine, .cm-activeLineGutter": { background: color("surface") },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": {
    background: color("selection"),
  },
  ".cm-tooltip": { background: color("surface"), border: `1px solid ${color("border")}` },
});

/** YAML の編集に使う拡張。変わるたびに onChange へ文書全体を渡す */
export function editorExtensions(onChange: (source: string) => void): Extension[] {
  return [
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightActiveLine(),
    drawSelection(),
    history(),
    indentOnInput(),
    yaml(),
    syntaxHighlighting(HIGHLIGHT),
    lintGutter(),
    keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap]),
    THEME,
    EditorView.updateListener.of(function (update) {
      if (update.docChanged) {
        onChange(update.state.doc.toString());
      }
    }),
  ];
}

/** n 行目（1 始まり）。文書の外を指していれば最初か最後の行にする */
export function lineAt(doc: Text, n: number): Line {
  return doc.line(Math.min(Math.max(n, 1), doc.lines));
}
