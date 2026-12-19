import type { Messages } from "./messages.ts";

type Props = {
  t: Messages;
  title: string;
  errors: string[];
  dirty: boolean;
  notice: string | null;
  busy: boolean;
  readOnly: boolean;
  isNew: boolean;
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
