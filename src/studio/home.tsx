import { useEffect, useState } from "react";
import type { RunResult } from "../workflow/engine.ts";
import type { StudioApi } from "./api-client.ts";
import type { Messages } from "./messages.ts";
import { navigate } from "./route.ts";
import { RunList } from "./run-view.tsx";

/** 何も開いていないときの画面。直近の実行を並べる */
export function Home({ api, t }: { api: StudioApi; t: Messages }) {
  const [runs, setRuns] = useState<RunResult[]>([]);
  useEffect(
    function loadRuns() {
      void api.runs().then(function show(result) {
        setRuns(result.ok ? result.value : []);
      });
    },
    [api],
  );
  return (
    <div className="home">
      <p className="empty">{t.pickWorkflow}</p>
      <h2 className="pane-title">{t.recentRuns}</h2>
      <RunList
        t={t}
        runs={runs}
        selected={undefined}
        onSelect={function openRun(run) {
          navigate({ kind: "run", id: run.id });
        }}
      />
    </div>
  );
}
