import { type ReactNode, useCallback, useEffect, useState } from "react";
import { Group, Panel, Separator } from "react-resizable-panels";
import type { StudioApi, StudioState, WorkflowSummary } from "./api-client.ts";
import { Home } from "./home.tsx";
import { MESSAGES } from "./messages.ts";
import { OpenWorkflow } from "./open-workflow.tsx";
import { navigate, useRoute } from "./route.ts";
import { WorkflowList } from "./workflow-list.tsx";

type Props = {
  api: StudioApi;
  /** 一番上に出す帯（デモの説明など） */
  banner?: ReactNode;
};

/** Studio 全体。左に一覧、右に開いたワークフロー（無ければ直近の実行） */
export function App({ api, banner }: Props) {
  const route = useRoute();
  const [state, setState] = useState<StudioState | null>(null);
  const [workflows, setWorkflows] = useState<WorkflowSummary[]>([]);
  const [active, setActive] = useState<string | null>(null);

  const refresh = useCallback(
    async function refresh(): Promise<void> {
      const [nextState, list] = await Promise.all([api.state(), api.workflows()]);
      if (nextState.ok) {
        setState(nextState.value);
      }
      setWorkflows(list.ok ? list.value : []);
    },
    [api],
  );
  useEffect(
    function loadOnce() {
      void refresh();
    },
    [refresh],
  );
  const locale = state?.locale;
  useEffect(
    function setDocumentLanguage() {
      if (locale !== undefined) {
        document.documentElement.lang = locale;
      }
    },
    [locale],
  );

  if (state === null) {
    return null;
  }
  const t = MESSAGES[state.locale];
  const note = state.testRunNote ?? (state.readOnly ? t.testRunNoteReadOnly : t.testRunNote);
  return (
    <div className="studio">
      {banner}
      <header className="studio-bar">
        <a className="logo" href="#/">
          tasuki
        </a>
        <span className="muted">{t.slackStatus(state.slackConnected)}</span>
      </header>
      <Group orientation="horizontal" className="studio-body">
        <Panel defaultSize="18%" minSize="12%" collapsible className="pane sidebar">
          <WorkflowList
            t={t}
            state={state}
            workflows={workflows}
            active={route.kind === "home" ? null : active}
            route={route}
          />
        </Panel>
        <Separator className="separator" />
        <Panel minSize="40%">
          {route.kind === "home" || (route.kind === "new" && state.readOnly) ? (
            <Home api={api} t={t} />
          ) : (
            <OpenWorkflow
              api={api}
              t={t}
              route={route}
              readOnly={state.readOnly}
              testRunNote={note}
              onOpened={setActive}
              onSaved={function saved(id) {
                void refresh();
                if (route.kind === "new") {
                  navigate({ kind: "workflow", id });
                }
              }}
            />
          )}
        </Panel>
      </Group>
    </div>
  );
}
