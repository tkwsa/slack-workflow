import type { App } from "@slack/bolt";
import type { Runner } from "../workflow/runner.ts";
import type { JsonObject, Workflow } from "../workflow/schema.ts";
import type { WorkflowStore } from "../workflow/store.ts";
import { isDuplicateDelivery } from "./bolt.ts";
import { createBotThrottle } from "./bot-throttle.ts";
import {
  isOwnPost,
  matchCommand,
  matchMention,
  matchMessage,
  messageText,
  stripMention,
} from "./match.ts";
import { failureReplies } from "./replies.ts";

/**
 * Slack のイベントをワークフローに振り分ける。当たったワークフローは並列に動かす。
 * 定義はイベントのたびにストアから読むので、画面で編集した内容は再起動なしで効く。
 * Slack は 3 秒以内の応答を求めるので、コマンドは先に ack してから実行する。
 */
export function registerHandlers(app: App, store: WorkflowStore, run: Runner): void {
  app.use(async function ({ context, next }) {
    if (isDuplicateDelivery(context.retryNum, context.retryReason)) {
      return;
    }
    await next();
  });

  const throttle = createBotThrottle();

  function runAll(workflows: Workflow[], trigger: JsonObject) {
    return Promise.all(
      workflows.map(function (workflow) {
        return run(workflow, trigger, { mode: "live", source: "slack" });
      }),
    );
  }

  app.command(/.*/, async function ({ command, ack, respond }) {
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
    for (const text of failureReplies(runs)) {
      await respond({ response_type: "ephemeral", text });
    }
  });

  app.message(async function ({ message, context }) {
    // 編集・削除などの subtype 付きは無視する。bot_message（Webhook などからの投稿）は受ける
    if (message.subtype !== undefined && message.subtype !== "bot_message") {
      return;
    }
    const user = "user" in message ? message.user : undefined;
    if (isOwnPost({ botId: message.bot_id, user }, context)) {
      return;
    }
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

  app.event("app_mention", async function ({ event, context }) {
    if (isOwnPost({ botId: event.bot_id, user: event.user }, context)) {
      return;
    }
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

  app.error(async function (error) {
    console.error("[slack]", error);
  });
}
