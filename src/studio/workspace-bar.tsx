import type { RefObject } from "react";
import type { EditorCommands } from "./editor-actions.ts";
import type { Messages } from "./messages.ts";
import { VIEW_MODES, type ViewMode } from "./use-view-mode.ts";

type Props = {
  t: Messages;
  title: string;
  errors: string[];
  dirty: boolean;
  notice: string | null;
  busy: boolean;
  readOnly: boolean;
  isNew: boolean;
  mode: ViewMode;
  onMode: (mode: ViewMode) => void;
  commands: RefObject<EditorCommands | null>;
  onSave: () => void;
  onTestRun: () => void;
};

/** 開いている定義の名前・状態と、保存・テスト実行のボタン */
export function WorkspaceBar(props: Props) {
  const { t, errors } = props;
  const valid = errors.length === 0;
  return (
    <header className="workspace-bar">
      <h1 className="workspace-title">{props.title}</h1>
      <span className={valid ? "chip ok" : "chip error"} role="status">
        {valid ? t.valid : `${t.invalidDefinition} (${errors.length})`}
      </span>
      {props.dirty ? <span className="chip">{t.unsaved}</span> : null}
      {props.notice === null ? null : <span className="chip ok">{props.notice}</span>}
      {props.readOnly ? <span className="muted read-only">{t.readOnlyNote}</span> : null}
      <div className="workspace-actions">
        <fieldset className="view-modes">
          {VIEW_MODES.map(function renderMode(mode) {
            return (
              <button
                key={mode}
                type="button"
                aria-pressed={props.mode === mode}
                onClick={function choose() {
                  props.onMode(mode);
                }}
              >
                {t.viewModes[mode]}
              </button>
            );
          })}
        </fieldset>
        {props.readOnly ? null : (
          <>
            <button
              type="button"
              title={t.undo}
              aria-label={t.undo}
              onClick={function undo() {
                props.commands.current?.undo();
              }}
            >
              ↶
            </button>
            <button
              type="button"
              title={t.redo}
              aria-label={t.redo}
              onClick={function redo() {
                props.commands.current?.redo();
              }}
            >
              ↷
            </button>
          </>
        )}
        {props.readOnly ? null : (
          <button
            type="button"
            disabled={props.busy}
            onClick={function save() {
              props.onSave();
            }}
          >
            {props.isNew ? t.create : t.save}
          </button>
        )}
        <button
          type="button"
          className="primary"
          disabled={props.busy || (props.readOnly && props.isNew)}
          onClick={function testRun() {
            props.onTestRun();
          }}
        >
          {props.busy ? t.running : `▶ ${t.testRun}`}
        </button>
      </div>
    </header>
  );
}
