import type { JsonObject, Trigger } from "./schema.ts";

type ScheduleTrigger = Extract<Trigger, { type: "schedule" }>;

/** 定期実行で起動したときのトリガー入力 */
export function scheduleInput(trigger: ScheduleTrigger, now: Date = new Date()): JsonObject {
  return {
    channel: trigger.channel,
    firedAt: now.toISOString(),
  };
}

const SAMPLE_USER = "U0123456789";
const SAMPLE_CHANNEL = "C0123456789";
const SAMPLE_BOT = "B0123456789";

/**
 * 画面からテスト実行するときの、トリガーごとのサンプル入力。
 * Slack から起動したときの入力（slack/handlers.ts）と同じ形にする。
 */
export function sampleInput(trigger: Trigger, now: Date = new Date()): JsonObject {
  switch (trigger.type) {
    case "command":
      return { user: SAMPLE_USER, channel: SAMPLE_CHANNEL, command: trigger.command, text: "" };
    case "message":
    case "mention":
      return {
        user: SAMPLE_USER,
        channel: SAMPLE_CHANNEL,
        text: "hello",
        ts: (now.getTime() / 1000).toFixed(6),
        // bot の投稿でも起動するトリガーなら、bot の投稿として試せる形にする
        ...(trigger.bots ? { bot: SAMPLE_BOT } : {}),
      };
    case "schedule":
      return scheduleInput(trigger, now);
  }
}
