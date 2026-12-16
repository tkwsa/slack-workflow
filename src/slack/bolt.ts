import { App, LogLevel } from "@slack/bolt";
import type { SlackPoster } from "../workflow/engine.ts";
import type { Runner } from "../workflow/runner.ts";
import type { JsonObject, Workflow } from "../workflow/schema.ts";
import type { WorkflowStore } from "../workflow/store.ts";
import type { SlackConfig } from "./config.ts";
import {
  createBotRateLimit,
  isOwnPost,
  matchCommand,
  matchMention,
  matchMessage,
  messageText,
  stripMention,
} from "./match.ts";

/**
 * 応答が遅れて Slack が送り直したイベントか。最初の配信は届いて動いているので、二重に動かさないよう捨てる。
 * 接続エラーや 5xx での送り直し（起動中など）は最初の配信が届いていないので、捨てずに動かす
 */
export function isDuplicateDelivery(
  retryNum: number | undefined,
  retryReason: string | undefined,
): boolean {
  return retryNum !== undefined && retryNum > 0 && retryReason === "http_timeout";
}

export type BoltApp = {
  app: App;
  poster: SlackPoster;
  /** Slack から受け始める。終わったら接続のしかたを表す文を返す */
  start: () => Promise<string>;
};

/** bot の投稿で起動できる回数（ワークフローとチャンネルの組ごと、1 分あたり） */
const BOT_RUNS_PER_MINUTE = 5;

/**
 * socket: Socket Mode で動かす。公開 URL なしで手元から Slack につながる。
 * http: Events API で受ける。署名を Bolt が検証し、コマンドとイベントは先に ack する（3 秒以内）。
 * トークンの検証は init() まで遅らせる（コンストラクタで検証すると、失敗が捕まえられずにプロセスが落ちる）
 */
export function createBoltApp(config: SlackConfig): BoltApp {
  const app =
    config.mode === "socket"
      ? new App({
          token: config.botToken,
          appToken: config.appToken,
          socketMode: true,
          deferInitialization: true,
          logLevel: LogLevel.INFO,
        })
      : new App({
          token: config.botToken,
          signingSecret: config.signingSecret,
          deferInitialization: true,
          logLevel: LogLevel.INFO,
        });
  const poster: SlackPoster = {
    async postMessage({ channel, text, threadTs }) {
      const result = await app.client.chat.postMessage({ channel, text, thread_ts: threadTs });
      return { channel: result.channel ?? channel, ts: result.ts ?? "" };
    },
  };
  async function start(): Promise<string> {
    await app.init();
    if (config.mode === "socket") {
      await app.start();
      return "Socket Mode で接続した";
    }
    await app.start({ port: config.port, host: config.host });
    return `http://${config.host}:${config.port}/slack/events で受ける`;
  }
  return { app, poster, start };
}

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

  const allowBotRun = createBotRateLimit({ max: BOT_RUNS_PER_MINUTE, windowMs: 60_000 });
  /** bot の投稿で起動するワークフローのうち、回数の上限に収まるものだけ（超えたものはログに残す） */
  function throttle(workflows: Workflow[], channel: string): Workflow[] {
    return workflows.filter(function (workflow) {
      const allowed = allowBotRun(`${workflow.id}:${channel}`, Date.now());
      if (!allowed) {
        console.warn(
          `[slack] bot の投稿での起動が 1 分に ${BOT_RUNS_PER_MINUTE} 回を超えたので止めた（${workflow.id} / ${channel}）`,
        );
      }
      return allowed;
    });
  }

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
    for (const result of runs) {
      if (result.error === undefined) {
        continue;
      }
      // onError が知らせ終えたなら、同じ失敗を本人にもう一度は返さない
      const reported =
        result.onError?.every(function (step) {
          return step.status !== "failed";
        }) === true;
      if (reported) {
        continue;
      }
      await respond({
        response_type: "ephemeral",
        text: `ワークフロー「${result.workflowName}」が失敗した: ${result.error.stepId} ${result.error.message}`,
      });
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
