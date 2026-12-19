import type { RunResult } from "../workflow/engine.ts";
import type { Messages } from "./messages.ts";
import { RunList, RunView } from "./run-view.tsx";

export type BottomTab = "input" | "result" | "runs";

type Props = {
  t: Messages;
  tab: BottomTab;
  onTab: (tab: BottomTab) => void;
  payload: string;
  /** トリガー入力が読めないときの文 */
  payloadError: string | null;
  onPayload: (payload: string) => void;
  note: string;
  run: RunResult | null;
  runs: RunResult[];
  onOpenRun: (run: RunResult) => void;
};

/** 下のペイン。テスト用の入力・実行結果・実行の一覧を切り替える */
export function BottomPanel(props: Props) {
  const { t, tab, run } = props;
  const labels: Record<BottomTab, string> = {
    input: t.testInput,
    result: t.testResult,
    runs: t.recentRuns,
  };
  return (
    <section className="bottom-panel">
      <div role="tablist" className="tabs">
        {(Object.keys(labels) as BottomTab[]).map(function renderTab(key) {
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={function selectTab() {
                props.onTab(key);
              }}
            >
              {labels[key]}
            </button>
          );
        })}
      </div>
      <div className="tab-body">
        {tab === "input" ? (
          <div className="test-input">
            <textarea
              spellCheck={false}
              aria-label={t.testInput}
              value={props.payload}
              onChange={function editPayload(event) {
                props.onPayload(event.target.value);
              }}
            />
            {props.payloadError === null ? null : <p className="failed">{props.payloadError}</p>}
            <p className="muted">{props.note}</p>
          </div>
        ) : null}
        {tab === "result" ? (
          run === null ? (
            <p className="muted">{t.noRuns}</p>
          ) : (
            <RunView t={t} run={run} />
          )
        ) : null}
        {tab === "runs" ? (
          <RunList t={t} runs={props.runs} selected={run?.id} onSelect={props.onOpenRun} />
        ) : null}
      </div>
    </section>
  );
}
