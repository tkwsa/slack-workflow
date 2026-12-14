import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { matchCommand, matchMention, matchMessage, stripMention } from "../src/slack/match.ts";
import type { Workflow } from "../src/workflow/schema.ts";

const step = { id: "s", type: "template", text: "x" } as const;
const workflows: Workflow[] = [
  { id: "cmd", name: "cmd", trigger: { type: "command", command: "/a" }, steps: [step] },
  { id: "msg", name: "msg", trigger: { type: "message", pattern: "^hello" }, steps: [step] },
  { id: "any", name: "any", trigger: { type: "mention" }, steps: [step] },
  { id: "deploy", name: "deploy", trigger: { type: "mention", pattern: "deploy" }, steps: [step] },
];
const ids = (list: Workflow[]): string[] => list.map((workflow) => workflow.id);

describe("match", () => {
  it("コマンド名が一致するものだけ", () => {
    assert.deepEqual(ids(matchCommand(workflows, "/a")), ["cmd"]);
    assert.deepEqual(ids(matchCommand(workflows, "/b")), []);
  });

  it("メッセージは pattern で判定する", () => {
    assert.deepEqual(ids(matchMessage(workflows, "hello there")), ["msg"]);
    assert.deepEqual(ids(matchMessage(workflows, "say hello")), []);
  });

  it("pattern の無いメンションはすべてに当たる", () => {
    assert.deepEqual(ids(matchMention(workflows, "deploy now")), ["any", "deploy"]);
    assert.deepEqual(ids(matchMention(workflows, "hi")), ["any"]);
  });

  it("先頭のメンションを外す", () => {
    assert.equal(stripMention("<@U0ABC123> deploy now"), "deploy now");
    assert.equal(stripMention("no mention"), "no mention");
  });
});
