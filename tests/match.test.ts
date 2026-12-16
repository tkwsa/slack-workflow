import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createBotRateLimit,
  isOwnPost,
  matchCommand,
  matchMention,
  matchMessage,
  messageText,
  stripMention,
} from "../src/slack/match.ts";
import type { Workflow } from "../src/workflow/schema.ts";

const step = { id: "s", type: "template", text: "x" } as const;
const workflows: Workflow[] = [
  { id: "cmd", name: "cmd", trigger: { type: "command", command: "/a" }, steps: [step] },
  {
    id: "msg",
    name: "msg",
    trigger: { type: "message", pattern: "^hello", bots: false },
    steps: [step],
  },
  {
    id: "alert",
    name: "alert",
    trigger: { type: "message", pattern: "^hello", bots: true },
    steps: [step],
  },
  { id: "any", name: "any", trigger: { type: "mention", bots: false }, steps: [step] },
  {
    id: "deploy",
    name: "deploy",
    trigger: { type: "mention", pattern: "deploy", bots: true },
    steps: [step],
  },
];
const ids = (list: Workflow[]): string[] => list.map((workflow) => workflow.id);

describe("match", () => {
  it("コマンド名が一致するものだけ", () => {
    assert.deepEqual(ids(matchCommand(workflows, "/a")), ["cmd"]);
    assert.deepEqual(ids(matchCommand(workflows, "/b")), []);
  });

  it("メッセージは pattern で判定する", () => {
    assert.deepEqual(ids(matchMessage(workflows, "hello there")), ["msg", "alert"]);
    assert.deepEqual(ids(matchMessage(workflows, "say hello")), []);
  });

  it("pattern の無いメンションはすべてに当たる", () => {
    assert.deepEqual(ids(matchMention(workflows, "deploy now")), ["any", "deploy"]);
    assert.deepEqual(ids(matchMention(workflows, "hi")), ["any"]);
  });

  it("bot の投稿は bots: true のトリガーにだけ当たる", () => {
    assert.deepEqual(ids(matchMessage(workflows, "hello there", true)), ["alert"]);
    assert.deepEqual(ids(matchMention(workflows, "deploy now", true)), ["deploy"]);
  });

  it("自分の投稿だけを捨て、自分の bot id が分からなければ bot の投稿は全部捨てる", () => {
    const self = { botId: "B-self", botUserId: "U-self" };
    assert.equal(isOwnPost({ botId: "B-self" }, self), true);
    assert.equal(isOwnPost({ user: "U-self" }, self), true);
    assert.equal(isOwnPost({ botId: "B-other" }, self), false);
    assert.equal(isOwnPost({ user: "U1" }, self), false);
    assert.equal(isOwnPost({ botId: "B-other" }, {}), true);
  });

  it("bot の投稿での起動は、組ごとに window の間 max 回まで", () => {
    const allow = createBotRateLimit({ max: 2, windowMs: 1000 });
    assert.deepEqual(
      [allow("a", 0), allow("a", 10), allow("a", 20), allow("b", 20), allow("a", 1005)],
      [true, true, false, true, true],
    );
  });

  it("本文と添付の文をつなげて判定に使う", () => {
    assert.equal(
      messageText({
        text: "",
        attachments: [{ pretext: "Alert", title: "CPU high", text: "", fallback: "CPU > 90%" }],
      }),
      "Alert\nCPU high\nCPU > 90%",
    );
    assert.equal(messageText({ text: "plain" }), "plain");
  });

  it("先頭のメンションを外す", () => {
    assert.equal(stripMention("<@U0ABC123> deploy now"), "deploy now");
    assert.equal(stripMention("no mention"), "no mention");
  });
});
