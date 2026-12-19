import type { StudioState, WorkflowSummary } from "./api-client.ts";
import { describeTrigger } from "./describe-trigger.ts";
import { formatTime } from "./format.ts";
import type { Messages } from "./messages.ts";
import { type Route, routeHref } from "./route.ts";

type Props = {
  t: Messages;
  state: StudioState;
  workflows: WorkflowSummary[];
  /** 開いているワークフローの id */
  active: string | null;
  route: Route;
};

/** 左のペイン。ワークフローの一覧と新規作成 */
export function WorkflowList({ t, state, workflows, active, route }: Props) {
  function nextRun(id: string): string | null {
    const job = state.jobs.find(function (item) {
      return item.workflowId === id;
    });
    return job?.nextRun ? t.nextRun(formatTime(t, job.nextRun)) : null;
  }
  return (
    <nav className="workflow-list" aria-label={t.workflows}>
      <h2 className="pane-title">{t.workflows}</h2>
      <ul>
        {workflows.map(function renderEntry(entry) {
          const next = nextRun(entry.id);
          return (
            <li key={entry.id}>
              <a
                href={routeHref({ kind: "workflow", id: entry.id })}
                aria-current={entry.id === active ? "page" : undefined}
              >
                <strong>{entry.ok ? entry.workflow.name : entry.id}</strong>
                <span className="muted">
                  {entry.ok ? describeTrigger(t, entry.workflow.trigger) : t.invalidDefinition}
                </span>
                {next === null ? null : <span className="muted">{next}</span>}
              </a>
            </li>
          );
        })}
      </ul>
      {state.readOnly ? null : (
        <a
          className="button new-workflow"
          href={routeHref({ kind: "new" })}
          aria-current={route.kind === "new" ? "page" : undefined}
        >
          + {t.newWorkflow}
        </a>
      )}
    </nav>
  );
}
