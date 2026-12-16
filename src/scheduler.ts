import { Cron } from "croner";
import type { Runner } from "./workflow/runner.ts";
import type { Workflow } from "./workflow/schema.ts";
import type { WorkflowStore } from "./workflow/store.ts";
import { scheduleInput } from "./workflow/trigger-input.ts";

export type ScheduledJob = { workflowId: string; nextRun: Date | null };

/** schedule トリガーのワークフローを cron で起動する */
export class Scheduler {
  readonly #run: Runner;
  #jobs: { workflowId: string; job: Cron }[] = [];

  constructor(run: Runner) {
    this.#run = run;
  }

  /** いまの定義で登録し直す。定義を保存したときに呼ぶ */
  reload(workflows: Workflow[]): void {
    this.stop();
    const run = this.#run;
    for (const workflow of workflows) {
      const { trigger } = workflow;
      if (trigger.type !== "schedule") {
        continue;
      }
      const job = new Cron(
        trigger.cron,
        { timezone: trigger.timezone, protect: true },
        async function () {
          await run(workflow, scheduleInput(trigger), { mode: "live", source: "schedule" });
        },
      );
      this.#jobs.push({ workflowId: workflow.id, job });
    }
  }

  /** 登録中のジョブと次回実行時刻 */
  jobs(): ScheduledJob[] {
    return this.#jobs.map(function ({ workflowId, job }) {
      return { workflowId, nextRun: job.nextRun() };
    });
  }

  stop(): void {
    for (const { job } of this.#jobs) {
      job.stop();
    }
    this.#jobs = [];
  }
}

/** 保存されている定義で登録し、定義を保存するたびに登録し直す */
export async function scheduleFromStore(scheduler: Scheduler, store: WorkflowStore): Promise<void> {
  scheduler.reload(await store.workflows());
  store.onChange(async function () {
    return scheduler.reload(await store.workflows());
  });
}
