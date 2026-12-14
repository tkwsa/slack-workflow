import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lookup, render } from "../src/workflow/template.ts";

const context = {
  trigger: { user: "U1", channel: "C1" },
  steps: { fetch: { status: 200, items: ["a", "b"], body: { ok: true } } },
};

describe("lookup", () => {
  it("ドット区切りで入れ子と配列をたどる", () => {
    assert.equal(lookup(context, "trigger.user"), "U1");
    assert.equal(lookup(context, "steps.fetch.items.1"), "b");
  });

  it("無いパスは undefined", () => {
    assert.equal(lookup(context, "steps.missing.value"), undefined);
    assert.equal(lookup(context, "trigger.user.name"), undefined);
  });
});

describe("render", () => {
  it("文字列の中のプレースホルダを埋める", () => {
    assert.equal(render("<@{{ trigger.user }}> in {{trigger.channel}}", context), "<@U1> in C1");
  });

  it("文字列以外の値は文字列か JSON にして埋める", () => {
    assert.equal(render("{{ steps.fetch.status }}", context), "200");
    assert.equal(render("{{ steps.fetch.body }}", context), '{"ok":true}');
  });

  it("無い値は空文字になる", () => {
    assert.equal(render("x{{ nothing }}y", context), "xy");
  });
});
