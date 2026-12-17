import type { Workflow } from "../workflow/schema.ts";
import { createBotRateLimit } from "./match.ts";

/** bot の投稿で起動できる回数（ワークフローとチャンネルの組ごと、1 分あたり） */
const BOT_RUNS_PER_MINUTE = 5;

/** bot の投稿で起動するワークフローのうち、回数の上限に収まるものだけを返す（超えたものはログに残す） */
export function createBotThrottle(): (workflows: Workflow[], channel: string) => Workflow[] {
  const allowBotRun = createBotRateLimit({ max: BOT_RUNS_PER_MINUTE, windowMs: 60_000 });
  return function (workflows, channel) {
    return workflows.filter(function (workflow) {
      const allowed = allowBotRun(`${workflow.id}:${channel}`, Date.now());
      if (!allowed) {
        console.warn(
          `[slack] bot の投稿での起動が 1 分に ${BOT_RUNS_PER_MINUTE} 回を超えたので止めた（${workflow.id} / ${channel}）`,
        );
      }
      return allowed;
    });
  };
}
