import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { RunHistory } from "../src/workflow/history.ts";
import { createRunner } from "../src/workflow/runner.ts";
import { fakeDeps, load } from "./helpers.ts";

const steps = `  - id: read
    type: http
    url: https://example.com/read
  - id: write
    type: http
    method: POST
    url: https://example.com/write
    body: "{}"
  - id: forced
    type: http
    method: POST
    url: https://example.com/forced
    sendInTest: true
`;

describe("テスト実行の http", () => {
  it("GET と sendInTest のステップだけ送り、ほかは送らずに dry-run と残す", async () => {
    const deps = fakeDeps();
    const run = await createRunner(deps, new RunHistory())(
      load(steps),
      {},
      { mode: "test", source: "ui" },
    );
    assert.equal(run.status, "succeeded");
    assert.deepEqual(
      deps.requests.map((request) => request.url),
      ["https://example.com/read", "https://example.com/forced"],
    );
    assert.deepEqual(run.steps[1]?.output, { status: null, ok: true, body: null, dryRun: true });
  });

  it("本番では全部送る", async () => {
    const deps = fakeDeps();
    await createRunner(deps, new RunHistory())(load(steps), {}, { mode: "live", source: "slack" });
    assert.equal(deps.requests.length, 3);
  });
});
