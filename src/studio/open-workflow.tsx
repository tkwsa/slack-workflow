import { useEffect, useState } from "react";
import type { StudioApi } from "./api-client.ts";
import { loadRoute, type Opened, type OpenRoute } from "./load-route.ts";
import type { Messages } from "./messages.ts";
import { RunView } from "./run-view.tsx";
import { Workspace } from "./workspace.tsx";

type Props = {
  api: StudioApi;
  t: Messages;
  route: OpenRoute;
  readOnly: boolean;
  testRunNote: string;
  onOpened: (id: string | null) => void;
  onSaved: (id: string) => void;
};

/** 場所に合わせて、編集画面（定義が無い実行なら結果だけ）を出す */
export function OpenWorkflow({ api, t, route, onOpened, ...rest }: Props) {
  const [opened, setOpened] = useState<Opened | "loading">("loading");
  const key = `${route.kind}:${"id" in route ? route.id : ""}`;
  useEffect(
    function load() {
      let current = true;
      setOpened("loading");
      void loadRoute(api, t, route).then(function show(result) {
        if (current) {
          setOpened(result);
          onOpened(result.kind === "workspace" ? result.id : null);
        }
      });
      return function cancel() {
        current = false;
      };
    },
    // 場所（key）が変わったときだけ読み直す
    [key],
  );
  if (opened === "loading") {
    return null;
  }
  if (opened.kind === "missing") {
    return <p className="empty">{t.notFound}</p>;
  }
  if (opened.kind === "run") {
    return (
      <div className="home">
        <RunView t={t} run={opened.run} />
      </div>
    );
  }
  return (
    <Workspace
      key={key}
      api={api}
      t={t}
      id={opened.id}
      source={opened.source}
      initialErrors={opened.errors}
      initialRun={opened.run}
      {...rest}
    />
  );
}
