import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Scheduler } from "../src/scheduler.ts";
import type { RunResult } from "../src/workflow/engine.ts";
import type { Workflow } from "../src/workflow/schema.ts";

const step = { id: "s", type: "template", text: "x" } as const;
const workflows: Workflow[] = [
  {
    id: "daily",
    name: "daily",
    trigger: { type: "schedule", cron: "0 9 * * *", timezone: "Asia/Tokyo", channel: "C1" },
    steps: [step],
  },
  { id: "cmd", name: "cmd", trigger: { type: "command", command: "/a" }, steps: [step] },
];

describe("Scheduler", () => {
  it("schedule トリガーだけを登録し、登録し直せる", () => {
    const scheduler = new Scheduler(async () => ({}) as RunResult);
    scheduler.reload(workflows);
    const jobs = scheduler.jobs();
    assert.deepEqual(
      jobs.map((job) => job.workflowId),
      ["daily"],
    );
    assert.ok(jobs[0]?.nextRun instanceof Date);

    scheduler.reload(workflows);
    assert.equal(scheduler.jobs().length, 1);

    scheduler.stop();
    assert.deepEqual(scheduler.jobs(), []);
  });
});
