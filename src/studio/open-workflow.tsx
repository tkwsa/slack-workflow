import { useEffect, useState } from "react";
import type { RunResult } from "../workflow/engine.ts";
import type { StudioApi } from "./api-client.ts";
import type { Messages } from "./messages.ts";
import type { Route } from "./route.ts";
import { Workspace } from "./workspace.tsx";

type Opened = { id: string | null; source: string; run: RunResult | null };

type Props = {
  api: StudioApi;
  t: Messages;
  route: Extract<Route, { kind: "new" | "workflow" | "run" }>;
  readOnly: boolean;
  testRunNote: string;
  onOpened: (id: string | null) => void;
  onSaved: (id: string) => void;
};

/** 開く定義（実行の場所なら、その実行のワークフローと結果）を読んでから編集画面を出す */
async function load(api: StudioApi, t: Messages, route: Props["route"]): Promise<Opened | null> {
  if (route.kind === "new") {
    return { id: null, source: t.newWorkflowSource, run: null };
  }
  const run = route.kind === "run" ? await api.run(route.id) : null;
  if (run !== null && !run.ok) {
    return null;
  }
  const id = run === null ? route.id : run.value.workflowId;
  const entry = await api.workflow(id);
  return entry.ok ? { id, source: entry.value.source, run: run?.value ?? null } : null;
}

export function OpenWorkflow({ api, t, route, onOpened, ...rest }: Props) {
  const [opened, setOpened] = useState<Opened | null | "loading">("loading");
  const key = `${route.kind}:${"id" in route ? route.id : ""}`;
  useEffect(
    function loadRoute() {
      let current = true;
      setOpened("loading");
      void load(api, t, route).then(function show(result) {
        if (current) {
          setOpened(result);
          onOpened(result?.id ?? null);
        }
      });
      return function cancel() {
        current = false;
      };
    },
    [key],
  );
  if (opened === "loading") {
    return null;
  }
  if (opened === null) {
    return <p className="empty">{t.notFound}</p>;
  }
  return (
    <Workspace
      key={key}
      api={api}
      t={t}
      id={opened.id}
      source={opened.source}
      initialRun={opened.run}
      {...rest}
    />
  );
}
