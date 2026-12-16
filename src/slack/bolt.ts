import { App, LogLevel } from "@slack/bolt";
import type { SlackPoster } from "../workflow/engine.ts";
import type { SlackConfig } from "./config.ts";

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
