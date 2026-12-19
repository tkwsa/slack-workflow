import type { RefObject } from "react";
import { Group, Panel, type PanelImperativeHandle, Separator } from "react-resizable-panels";
import type { EditorCommands } from "./editor-actions.ts";
import { GraphView } from "./graph-view.tsx";
import { Inspector } from "./inspector.tsx";
import type { Messages } from "./messages.ts";
import type { GuiEdit } from "./use-gui-edit.ts";
import type { useWorkspace } from "./use-workspace.ts";
import { YamlEditor } from "./yaml-editor.tsx";

type Panels = Record<"editor" | "graph" | "inspector", RefObject<PanelImperativeHandle | null>>;

type Props = {
  t: Messages;
  fitKey: string;
  readOnly: boolean;
  ws: ReturnType<typeof useWorkspace>;
  gui: GuiEdit;
  variables: string[];
  commands: RefObject<EditorCommands | null>;
  panels: Panels;
  onSelect: (path: string) => void;
};

/** 上の段。左から YAML エディタ・グラフ・選んだステップの設定 */
export function TopPanes({
  t,
  fitKey,
  readOnly,
  ws,
  gui,
  variables,
  commands,
  panels,
  onSelect,
}: Props) {
  const stale = !ws.draft.parsed.ok && ws.graph !== null;
  const edit = gui.enabled
    ? {
        onInsert(at: { seq: string; index: number }) {
          gui.insert(at.seq, at.index, "template");
        },
        onMove(path: string, toIndex: number) {
          gui.move(path, path.slice(0, path.lastIndexOf(".")), toIndex);
        },
      }
    : undefined;
  return (
    <Group orientation="horizontal">
      <Panel panelRef={panels.editor} defaultSize="38%" minSize="15%" collapsible className="pane">
        <h2 className="pane-title">{t.definition}</h2>
        <YamlEditor
          value={ws.draft.source}
          onChange={ws.edit}
          readOnly={readOnly}
          diagnostics={ws.diagnostics}
          focus={ws.focus}
          commands={commands}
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
      <Panel panelRef={panels.graph} minSize="20%" collapsible className="pane">
        <h2 className="pane-title">
          {t.graph}
          {stale ? <span className="stale">{t.staleGraph}</span> : null}
        </h2>
        {ws.graph === null ? null : (
          <GraphView
            graph={ws.graph}
            statuses={ws.statuses}
            selected={gui.selected}
            onSelect={onSelect}
            edit={edit}
            fitKey={fitKey}
          />
        )}
      </Panel>
      <Separator className="separator" />
      <Panel
        panelRef={panels.inspector}
        defaultSize="24%"
        minSize="15%"
        collapsible
        className="pane"
      >
        <Inspector t={t} source={ws.draft.source} gui={gui} variables={variables} />
      </Panel>
    </Group>
  );
}
