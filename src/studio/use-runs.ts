import { useCallback, useEffect, useState } from "react";
import type { RunResult } from "../workflow/engine.ts";
import type { StudioApi } from "./api-client.ts";

/** そのワークフローの直近の実行。新しいワークフロー（id が null）では空のまま */
export function useRuns(api: StudioApi, id: string | null) {
  const [runs, setRuns] = useState<RunResult[]>([]);
  const refresh = useCallback(
    async function refresh(): Promise<void> {
      if (id !== null) {
        const result = await api.runs(id);
        setRuns(result.ok ? result.value : []);
      }
    },
    [api, id],
  );
  useEffect(
    function loadRuns() {
      void refresh();
    },
    [refresh],
  );
  return { runs, refresh };
}
