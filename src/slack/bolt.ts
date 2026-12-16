import { App, LogLevel } from "@slack/bolt";
import type { SlackPoster } from "../workflow/engine.ts";
import type { Runner } from "../workflow/runner.ts";
import type { JsonObject, Workflow } from "../workflow/schema.ts";
import type { WorkflowStore } from "../workflow/store.ts";
import type { SlackConfig } from "./config.ts";
import { matchCommand, matchMention, matchMessage, stripMention } from "./match.ts";

/**
 * 応答が遅れて Slack が送り直したイベントか。最初の配信は届いて動いているので、二重に動かさないよう捨てる。
 * 接続エラーや 5xx での送り直し（起動中など）は最初の配信が届いていないので、捨てずに動かす
 */
export const isDuplicateDelivery = (
  retryNum: number | undefined,
  retryReason: string | undefined,
): boolean => retryNum !== undefined && retryNum > 0 && retryReason === "http_timeout";

export type BoltApp = {
  app: App;
  poster: SlackPoster;
  /** Slack から受け始める。終わったら接続のしかたを表す文を返す */
  start: () => Promise<string>;
};

/**
 * socket: Socket Mode で動かす。公開 URL なしで手元から Slack につながる。
 * http: Events API で受ける。署名を Bolt が検証し、コマンドとイベントは先に ack する（3 秒以内）。
 * トークンの検証は init() まで遅らせる（コンストラクタで検証すると、失敗が捕まえられずにプロセスが落ちる）
 */
export const createBoltApp = (config: SlackConfig): BoltApp => {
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
  const start = async (): Promise<string> => {
    await app.init();
    if (config.mode === "socket") {
      await app.start();
      return "Socket Mode で接続した";
    }
    await app.start({ port: config.port, host: config.host });
    return `http://${config.host}:${config.port}/slack/events で受ける`;
  };
  return { app, poster, start };
};

/**
 * Slack のイベントをワークフローに振り分ける。当たったワークフローは並列に動かす。
 * 定義はイベントのたびにストアから読むので、画面で編集した内容は再起動なしで効く。
 * Slack は 3 秒以内の応答を求めるので、コマンドは先に ack してから実行する。
 */
export const registerHandlers = (app: App, store: WorkflowStore, run: Runner): void => {
  app.use(async ({ context, next }) => {
    if (isDuplicateDelivery(context.retryNum, context.retryReason)) return;
    await next();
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
      await respond({
        response_type: "ephemeral",
        text: `ワークフロー「${result.workflowName}」が失敗した: ${result.error.stepId} ${result.error.message}`,
      });
    }
  });

  app.message(async ({ message }) => {
    // 編集・削除などの subtype 付きと、Bot 自身の投稿（無限ループ防止）は無視する
    if (message.subtype !== undefined || message.bot_id !== undefined) return;
    const text = message.text ?? "";
    await runAll(matchMessage(await store.workflows(), text), {
      user: message.user,
      channel: message.channel,
      text,
      ts: message.ts,
    });
  });

  app.event("app_mention", async ({ event }) => {
    if (event.bot_id !== undefined) return;
    const text = stripMention(event.text);
    await runAll(matchMention(await store.workflows(), text), {
      user: event.user ?? "",
      channel: event.channel,
      text,
      ts: event.ts,
    });
  });

  app.error(async (error) => {
    console.error("[slack]", error);
  });
};
