import { useMemo, useRef } from "react";
import { Group, Panel, Separator } from "react-resizable-panels";
import { BottomPanel } from "./bottom-panel.tsx";
import { variablesAt } from "./edit/variables.ts";
import type { EditorCommands } from "./editor-actions.ts";
import { TopPanes } from "./top-panes.tsx";
import { useGuiEdit } from "./use-gui-edit.ts";
import { useViewMode } from "./use-view-mode.ts";
import { useWorkspace, type WorkspaceProps } from "./use-workspace.ts";
import { WorkspaceBar } from "./workspace-bar.tsx";

type Props = WorkspaceProps & { testRunNote: string };

/** 1 本のワークフローを開いた画面。上に YAML・グラフ・設定、下にテスト入力と実行結果 */
export function Workspace(props: Props) {
  const { t, id, readOnly } = props;
  const ws = useWorkspace(props);
  const workflow = ws.draft.parsed.ok ? ws.draft.parsed.workflow : null;
  const gui = useGuiEdit({ source: ws.draft.source, workflow, readOnly, edit: ws.edit });
  const view = useViewMode();
  const commands = useRef<EditorCommands | null>(null);
  const variables = useMemo(
    function listVariables() {
      const base = ws.draft.lastValid;
      return gui.selected === null || base === null ? [] : variablesAt(base, gui.selected, ws.run);
    },
    [gui.selected, ws.draft.lastValid, ws.run],
  );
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
        mode={view.mode}
        onMode={view.setMode}
        commands={commands}
        onSave={ws.save}
        onTestRun={ws.testRun}
      />
      <Group orientation="vertical" className="workspace-body">
        <Panel defaultSize="66%" minSize="20%">
          <TopPanes
            t={t}
            fitKey={id ?? "new"}
            readOnly={readOnly}
            ws={ws}
            gui={gui}
            variables={variables}
            commands={commands}
            panels={view.panels}
            onSelect={function select(path) {
              gui.select(path);
              // グラフだけを見ているときは、隠れたエディタへカーソルを奪わない
              if (view.mode !== "visual") {
                ws.select(path);
              }
            }}
          />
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
