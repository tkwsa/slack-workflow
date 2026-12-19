import type { StepResult } from "../workflow/engine.ts";
import { formatJson } from "./format.ts";
import type { Messages } from "./messages.ts";

function skipText(t: Messages, step: StepResult): string | undefined {
  return step.skip === undefined ? step.reason : t.skipCause(step.skip);
}

function Json({ label, value, open }: { label: string; value: unknown; open?: boolean }) {
  return (
    <details open={open}>
      <summary>{label}</summary>
      <pre>{formatJson(value)}</pre>
    </details>
  );
}

/** 実行結果の 1 ステップ。loop と workflow は中の結果を入れ子で出す */
export function StepResultView({ t, step }: { t: Messages; step: StepResult }) {
  const skip = skipText(t, step);
  return (
    <li className={`step-result ${step.status}`}>
      <div className="step-result-head">
        <span className="status-dot" data-status={step.status} />
        <strong>{step.id}</strong>
        <span className="badge">{step.type}</span>
        <span className={step.status}>{step.status}</span>
        <span className="muted">{step.durationMs} ms</span>
        {skip === undefined ? null : <span className="muted">{skip}</span>}
      </div>
      {step.error === undefined ? null : <p className="failed">{step.error}</p>}
      {step.iterations === undefined ? null : (
        <details>
          <summary>{t.iterations(step.iterations.length)}</summary>
          {step.iterations.map(function renderIteration(iteration) {
            return (
              <div className="iteration" key={iteration.index}>
                <span className="muted">{t.iterationIndex(iteration.index)}</span>{" "}
                <code>{JSON.stringify(iteration.item)}</code>
                <StepList t={t} steps={iteration.steps} />
              </div>
            );
          })}
        </details>
      )}
      {step.calls === undefined ? null : (
        <details>
          <summary>{t.calls(step.calls.length)}</summary>
          <div className="iteration">
            <StepList t={t} steps={step.calls} />
          </div>
        </details>
      )}
      {step.input === undefined ? null : <Json label="input" value={step.input} />}
      {step.output === undefined ? null : <Json label="output" value={step.output} open />}
    </li>
  );
}

export function StepList({ t, steps }: { t: Messages; steps: StepResult[] }) {
  return (
    <ul className="step-list">
      {steps.map(function renderStep(step) {
        return <StepResultView key={step.id} t={t} step={step} />;
      })}
    </ul>
  );
}
