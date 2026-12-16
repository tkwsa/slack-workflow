/** Slack とのつなぎ方。socket は手元から（公開 URL 不要）、http は Events API で受ける（リクエストが来たときだけ動かせる） */
export type SlackConfig =
  | { mode: "socket"; botToken: string; appToken: string }
  | { mode: "http"; botToken: string; signingSecret: string; port: number; host: string };

/** 読んだ結果。必要な環境変数が足りなければ、その名前（Slack にはつながず、画面とテスト実行だけ動く） */
export type SlackConfigResult =
  { ok: true; config: SlackConfig } | { ok: false; missing: string[] };

const DEFAULT_HTTP_PORT = 3001;
const DEFAULT_UI_PORT = 3000;

function value(env: Record<string, string | undefined>, name: string): string {
  return env[name] ?? "";
}

function missingOf(env: Record<string, string | undefined>, names: string[]): string[] {
  return names.filter(function (name) {
    return value(env, name) === "";
  });
}

/**
 * 環境変数から Slack の設定を読む。
 * SLACK_MODE やポートの書き間違いは、気づかずに別のつなぎ方で動いたり受け口が開かなかったりしないよう起動を止める
 */
export function slackConfigFromEnv(env: Record<string, string | undefined>): SlackConfigResult {
  const mode = value(env, "SLACK_MODE") === "" ? "socket" : value(env, "SLACK_MODE");
  if (mode === "socket") {
    const missing = missingOf(env, ["SLACK_BOT_TOKEN", "SLACK_APP_TOKEN"]);
    if (missing.length > 0) {
      return { ok: false, missing };
    }
    return {
      ok: true,
      config: {
        mode,
        botToken: value(env, "SLACK_BOT_TOKEN"),
        appToken: value(env, "SLACK_APP_TOKEN"),
      },
    };
  }
  if (mode === "http") {
    const missing = missingOf(env, ["SLACK_BOT_TOKEN", "SLACK_SIGNING_SECRET"]);
    if (missing.length > 0) {
      return { ok: false, missing };
    }
    const rawPort = value(env, "SLACK_PORT");
    const port = rawPort === "" ? DEFAULT_HTTP_PORT : Number(rawPort);
    if (!Number.isInteger(port) || port <= 0 || port > 65_535) {
      throw new Error(`SLACK_PORT はポート番号にする（${rawPort}）`);
    }
    const uiPort = value(env, "PORT") === "" ? DEFAULT_UI_PORT : Number(value(env, "PORT"));
    if (port === uiPort) {
      throw new Error(`SLACK_PORT（${port}）は画面の PORT と別のポートにする`);
    }
    const host = value(env, "SLACK_HOST") === "" ? "0.0.0.0" : value(env, "SLACK_HOST");
    return {
      ok: true,
      config: {
        mode,
        botToken: value(env, "SLACK_BOT_TOKEN"),
        signingSecret: value(env, "SLACK_SIGNING_SECRET"),
        port,
        host,
      },
    };
  }
  throw new Error(`SLACK_MODE は socket か http にする（${mode}）`);
}
