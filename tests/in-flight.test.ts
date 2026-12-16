import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RunResult } from "../src/workflow/engine.ts";
import { type Runner, trackInFlight } from "../src/workflow/runner.ts";
import { load } from "./helpers.ts";

const workflow = load(`  - id: t
    type: template
    text: x
`);

/** 呼ばれたら、release を呼ぶまで終わらない Runner */
const pending = (): { run: Runner; release: () => void } => {
  let release = () => {};
  const run: Runner = () =>
    new Promise<RunResult>((done) => {
      release = () => done({} as RunResult);
    });
  return { run, release: () => release() };
};

describe("trackInFlight", () => {
  it("drain は実行中のワークフローが終わるまで待つ", async () => {
    const { run, release } = pending();
    const tracked = trackInFlight(run);
    void tracked.run(workflow, {}, { mode: "live", source: "slack" });
    let drained = false;
    const draining = tracked.drain(1000).then(() => {
      drained = true;
    });
    await new Promise((done) => setTimeout(done, 10));
    assert.equal(drained, false);
    release();
    await draining;
    assert.equal(drained, true);
  });

  it("終わらなくても timeoutMs で返る", async () => {
    const tracked = trackInFlight(pending().run);
    void tracked.run(workflow, {}, { mode: "live", source: "slack" });
    const begin = Date.now();
    await tracked.drain(30);
    assert.ok(Date.now() - begin < 1000);
  });
});
