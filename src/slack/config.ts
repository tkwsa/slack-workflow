/** Slack とのつなぎ方。socket は手元から（公開 URL 不要）、http は Events API で受ける（リクエストが来たときだけ動かせる） */
export type SlackConfig =
  | { mode: "socket"; botToken: string; appToken: string }
  | { mode: "http"; botToken: string; signingSecret: string; port: number; host: string };

const DEFAULT_HTTP_PORT = 3001;

/**
 * 環境変数から Slack の設定を読む。必要なトークンが無ければ null（Slack にはつながず、画面とテスト実行だけ動く）。
 * SLACK_MODE の書き間違いは、気づかずに別のつなぎ方で動かないよう起動を止める
 */
export const slackConfigFromEnv = (env: Record<string, string | undefined>): SlackConfig | null => {
  const mode = env.SLACK_MODE === undefined || env.SLACK_MODE === "" ? "socket" : env.SLACK_MODE;
  const botToken = env.SLACK_BOT_TOKEN ?? "";
  if (mode === "socket") {
    const appToken = env.SLACK_APP_TOKEN ?? "";
    return botToken === "" || appToken === "" ? null : { mode, botToken, appToken };
  }
  if (mode === "http") {
    const signingSecret = env.SLACK_SIGNING_SECRET ?? "";
    if (botToken === "" || signingSecret === "") return null;
    const rawPort = env.SLACK_PORT ?? "";
    const port = rawPort === "" ? DEFAULT_HTTP_PORT : Number(rawPort);
    if (!Number.isInteger(port) || port <= 0 || port > 65_535) {
      throw new Error(`SLACK_PORT はポート番号にする（${rawPort}）`);
    }
    const host = env.SLACK_HOST === undefined || env.SLACK_HOST === "" ? "0.0.0.0" : env.SLACK_HOST;
    return { mode, botToken, signingSecret, port, host };
  }
  throw new Error(`SLACK_MODE は socket か http にする（${mode}）`);
};

/** トークンが足りないときに出す案内 */
export const missingTokensMessage = (env: Record<string, string | undefined>): string =>
  env.SLACK_MODE === "http"
    ? "SLACK_BOT_TOKEN / SLACK_SIGNING_SECRET が無いので Slack にはつながない（画面とテスト実行だけ動く）"
    : "SLACK_BOT_TOKEN / SLACK_APP_TOKEN が無いので Slack にはつながない（画面とテスト実行だけ動く）";
