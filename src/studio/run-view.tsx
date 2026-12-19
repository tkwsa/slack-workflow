import type { RunResult } from "../workflow/engine.ts";
import { formatJson, formatTime } from "./format.ts";
import type { Messages } from "./messages.ts";
import { StepList } from "./step-result.tsx";

/** 1 回の実行の結果。onError を動かしたときはその結果も下に並べる */
export function RunView({ t, run }: { t: Messages; run: RunResult }) {
  return (
    <div className="run-view">
      <p className="run-meta">
        <span className={run.status}>{run.status}</span>
        <span className="badge">{t.runMode(run.mode)}</span>
        <span className="badge">{run.source}</span>
        <span className="muted">{formatTime(t, run.startedAt)}</span>
        {run.stoppedBy === undefined ? null : (
          <span className="badge">{t.stoppedBy(run.stoppedBy)}</span>
        )}
      </p>
      <details>
        <summary>{t.triggerInput}</summary>
        <pre>{formatJson(run.trigger)}</pre>
      </details>
      <StepList t={t} steps={run.steps} />
      {run.onError === undefined ? null : (
        <>
          <h3>{t.onError}</h3>
          <StepList t={t} steps={run.onError} />
        </>
      )}
    </div>
  );
}

type RunListProps = {
  t: Messages;
  runs: RunResult[];
  selected: string | undefined;
  onSelect: (run: RunResult) => void;
};

/** 実行の一覧。押すと結果を開く */
export function RunList({ t, runs, selected, onSelect }: RunListProps) {
  if (runs.length === 0) {
    return <p className="muted">{t.noRuns}</p>;
  }
  return (
    <ul className="run-list">
      {runs.map(function renderRun(run) {
        return (
          <li key={run.id}>
            <button
              type="button"
              aria-current={run.id === selected}
              onClick={function openRun() {
                onSelect(run);
              }}
            >
              <span className="status-dot" data-status={run.status} />
              <span>{formatTime(t, run.startedAt)}</span>
              <span>{run.workflowName}</span>
              <span className="muted">
                {run.mode} / {run.source}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
