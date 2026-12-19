import { Group, Panel, Separator } from "react-resizable-panels";
import { BottomPanel } from "./bottom-panel.tsx";
import { GraphView } from "./graph-view.tsx";
import { useWorkspace, type WorkspaceProps } from "./use-workspace.ts";
import { WorkspaceBar } from "./workspace-bar.tsx";
import { YamlEditor } from "./yaml-editor.tsx";

type Props = WorkspaceProps & { readOnly: boolean; testRunNote: string };

/** 1 本のワークフローを開いた画面。中央に YAML、右にグラフ、下にテスト入力と実行結果 */
export function Workspace(props: Props) {
  const { t, id, readOnly } = props;
  const ws = useWorkspace(props);
  const stale = !ws.draft.parsed.ok && ws.graph !== null;
  return (
    <div className="workspace">
      <WorkspaceBar
        t={t}
        title={id === null ? t.newWorkflow : `${id}.yaml`}
        errors={ws.errors}
        dirty={ws.draft.source !== ws.draft.saved}
        notice={ws.notice}
        busy={ws.busy}
        readOnly={readOnly}
        isNew={id === null}
        onSave={ws.save}
        onTestRun={ws.testRun}
      />
      <Group orientation="vertical" className="workspace-body">
        <Panel defaultSize="66%" minSize="20%">
          <Group orientation="horizontal">
            <Panel defaultSize="45%" minSize="20%" className="pane">
              <h2 className="pane-title">{t.definition}</h2>
              <YamlEditor
                value={ws.draft.source}
                onChange={ws.edit}
                readOnly={readOnly}
                diagnostics={ws.diagnostics}
                focus={ws.focus}
              />
              {ws.errors.length === 0 ? null : (
                <ul className="error-list">
                  {ws.errors.map(function renderError(error) {
                    return <li key={error}>{error}</li>;
                  })}
                </ul>
              )}
            </Panel>
            <Separator className="separator" />
            <Panel minSize="20%" className="pane">
              <h2 className="pane-title">
                {t.graph}
                {stale ? <span className="stale">{t.staleGraph}</span> : null}
              </h2>
              {ws.graph === null ? null : (
                <GraphView
                  graph={ws.graph}
                  statuses={ws.statuses}
                  onSelect={ws.select}
                  fitKey={id ?? "new"}
                />
              )}
            </Panel>
          </Group>
        </Panel>
        <Separator className="separator" />
        <Panel minSize="10%" collapsible className="pane">
          <BottomPanel
            t={t}
            tab={ws.tab}
            onTab={ws.setTab}
            payload={ws.payload}
            payloadError={ws.payloadError}
            onPayload={ws.setPayload}
            note={props.testRunNote}
            run={ws.run}
            runs={ws.runs}
            onOpenRun={function openRun(run) {
              ws.setRun(run);
              ws.setTab("result");
            }}
          />
        </Panel>
      </Group>
    </div>
  );
}
