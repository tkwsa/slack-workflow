import { App, LogLevel } from "@slack/bolt";
import type { SlackPoster } from "../workflow/engine.ts";
import type { Runner } from "../workflow/runner.ts";
import type { JsonObject, Workflow } from "../workflow/schema.ts";
import type { WorkflowStore } from "../workflow/store.ts";
import {
  createBotRateLimit,
  isOwnPost,
  matchCommand,
  matchMention,
  matchMessage,
  messageText,
  stripMention,
} from "./match.ts";

type SlackConfig = { botToken: string; appToken: string };

/** bot の投稿で起動できる回数（ワークフローとチャンネルの組ごと、1 分あたり） */
const BOT_RUNS_PER_MINUTE = 5;

/**
 * Socket Mode で動かす。公開 URL なしで手元から Slack につながる。
 * トークンの検証は init() まで遅らせる（コンストラクタで検証すると、失敗が捕まえられずにプロセスが落ちる）
 */
export const createBoltApp = (config: SlackConfig): { app: App; poster: SlackPoster } => {
  const app = new App({
    token: config.botToken,
    appToken: config.appToken,
    socketMode: true,
    deferInitialization: true,
    logLevel: LogLevel.INFO,
  });
  const poster: SlackPoster = {
    async postMessage({ channel, text, threadTs }) {
      const result = await app.client.chat.postMessage({ channel, text, thread_ts: threadTs });
      return { channel: result.channel ?? channel, ts: result.ts ?? "" };
    },
  };
  return { app, poster };
};

/**
 * Slack のイベントをワークフローに振り分ける。当たったワークフローは並列に動かす。
 * 定義はイベントのたびにストアから読むので、画面で編集した内容は再起動なしで効く。
 * Slack は 3 秒以内の応答を求めるので、コマンドは先に ack してから実行する。
 */
export const registerHandlers = (app: App, store: WorkflowStore, run: Runner): void => {
  const allowBotRun = createBotRateLimit({ max: BOT_RUNS_PER_MINUTE, windowMs: 60_000 });
  /** bot の投稿で起動するワークフローのうち、回数の上限に収まるものだけ（超えたものはログに残す） */
  const throttle = (workflows: Workflow[], channel: string): Workflow[] =>
    workflows.filter((workflow) => {
      const allowed = allowBotRun(`${workflow.id}:${channel}`, Date.now());
      if (!allowed) {
        console.warn(
          `[slack] bot の投稿での起動が 1 分に ${BOT_RUNS_PER_MINUTE} 回を超えたので止めた（${workflow.id} / ${channel}）`,
        );
      }
      return allowed;
    });

  const runAll = (workflows: Workflow[], trigger: JsonObject) =>
    Promise.all(
      workflows.map((workflow) => run(workflow, trigger, { mode: "live", source: "slack" })),
    );

  app.command(/.*/, async ({ command, ack, respond }) => {
    await ack();
    const workflows = matchCommand(await store.workflows(), command.command);
    if (workflows.length === 0) {
      await respond({
        response_type: "ephemeral",
        text: `${command.command} に対応するワークフローが無い`,
      });
      return;
    }
    const runs = await runAll(workflows, {
      user: command.user_id,
      channel: command.channel_id,
      command: command.command,
      text: command.text,
    });
    for (const result of runs) {
      if (result.error === undefined) continue;
      // onError が知らせ終えたなら、同じ失敗を本人にもう一度は返さない
      const reported = result.onError?.every((step) => step.status !== "failed") === true;
      if (reported) continue;
      await respond({
        response_type: "ephemeral",
        text: `ワークフロー「${result.workflowName}」が失敗した: ${result.error.stepId} ${result.error.message}`,
      });
    }
  });

  app.message(async ({ message, context }) => {
    // 編集・削除などの subtype 付きは無視する。bot_message（Webhook などからの投稿）は受ける
    if (message.subtype !== undefined && message.subtype !== "bot_message") return;
    const user = "user" in message ? message.user : undefined;
    if (isOwnPost({ botId: message.bot_id, user }, context)) return;
    const fromBot = message.bot_id !== undefined;
    // 添付の文をつなげるのは bot の投稿だけ（人の投稿の判定と trigger.text は今までどおり本文だけ）
    const text = fromBot ? messageText(message) : (message.text ?? "");
    const matched = matchMessage(await store.workflows(), text, fromBot);
    await runAll(fromBot ? throttle(matched, message.channel) : matched, {
      user: user ?? "",
      channel: message.channel,
      text,
      ts: message.ts,
      ...(fromBot ? { bot: message.bot_id ?? "" } : {}),
    });
  });

  app.event("app_mention", async ({ event, context }) => {
    if (isOwnPost({ botId: event.bot_id, user: event.user }, context)) return;
    const fromBot = event.bot_id !== undefined;
    const text = stripMention(event.text);
    const matched = matchMention(await store.workflows(), text, fromBot);
    await runAll(fromBot ? throttle(matched, event.channel) : matched, {
      user: event.user ?? "",
      channel: event.channel,
      text,
      ts: event.ts,
      ...(fromBot ? { bot: event.bot_id ?? "" } : {}),
    });
  });

  app.error(async (error) => {
    console.error("[slack]", error);
  });
};
