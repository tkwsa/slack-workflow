import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, it } from "node:test";
import { WorkflowStore } from "../src/workflow/store.ts";
import { directoryFiles } from "../src/workflow/store-fs.ts";

const source = (id: string, name = id) => `id: ${id}
name: ${name}
trigger:
  type: command
  command: /${id}
steps:
  - id: s
    type: template
    text: x
`;

describe("WorkflowStore", () => {
  let dir: string;
  let store: WorkflowStore;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "tasuki-"));
    store = new WorkflowStore(directoryFiles(dir));
  });

  it("作成した定義を一覧と取得で読める", async () => {
    const result = await store.create(source("alpha"));
    assert.ok(result.ok);
    assert.equal(await readFile(join(dir, "alpha.yaml"), "utf8"), source("alpha"));
    assert.deepEqual(
      (await store.list()).map((entry) => entry.id),
      ["alpha"],
    );
    assert.equal((await store.get("alpha"))?.ok, true);
  });

  it("同じ id は作成できない", async () => {
    await store.create(source("alpha"));
    const result = await store.create(source("alpha", "other"));
    assert.ok(!result.ok);
  });

  it("更新で id は変えられない", async () => {
    await store.create(source("alpha"));
    assert.ok(!(await store.update("alpha", source("beta"))).ok);
    assert.ok((await store.update("alpha", source("alpha", "renamed"))).ok);
    const entry = await store.get("alpha");
    assert.equal(entry?.ok && entry.workflow.name, "renamed");
  });

  it("壊れた定義も一覧にエラー付きで出す", async () => {
    await writeFile(join(dir, "broken.yaml"), "id: broken\n");
    await writeFile(join(dir, "mismatch.yaml"), source("other"));
    const entries = await store.list();
    assert.deepEqual(
      entries.map((entry) => [entry.id, entry.ok]),
      [
        ["broken", false],
        ["mismatch", false],
      ],
    );
    assert.deepEqual(await store.workflows(), []);
  });

  it("ファイル名に使えない id は読まない", async () => {
    assert.equal(await store.get("../etc/passwd"), null);
  });

  it("保存すると変更を通知する", async () => {
    let calls = 0;
    store.onChange(() => {
      calls += 1;
    });
    await store.create(source("alpha"));
    await store.update("alpha", source("alpha", "renamed"));
    await store.update("alpha", "broken");
    assert.equal(calls, 2);
  });
});
