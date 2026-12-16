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

  it("constructor や __proto__ などの継承したキーは引かない", () => {
    assert.equal(lookup(context, "trigger.constructor"), undefined);
    assert.equal(lookup(context, "trigger.__proto__"), undefined);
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

  it("url フィルタは URL 用にエスケープする", () => {
    const input = { trigger: { text: "a&admin=1#x y" } };
    assert.equal(render("q={{ trigger.text | url }}", input), "q=a%26admin%3D1%23x%20y");
  });

  it("json フィルタは JSON の値として埋める", () => {
    const input = { trigger: { text: 'say "hi"' } };
    assert.equal(render('{"q":{{ trigger.text | json }}}', input), '{"q":"say \\"hi\\""}');
    assert.equal(render("{{ nothing | json }}", input), "null");
  });

  it("不明なフィルタはエラー", () => {
    assert.throws(() => render("{{ trigger.user | upper }}", context), /不明なフィルタ/);
  });
});
