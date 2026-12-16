import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { slackConfigFromEnv } from "../src/slack/config.ts";

describe("slackConfigFromEnv", () => {
  it("既定は Socket Mode で、トークンが足りなければ null", () => {
    assert.deepEqual(slackConfigFromEnv({ SLACK_BOT_TOKEN: "xoxb", SLACK_APP_TOKEN: "xapp" }), {
      mode: "socket",
      botToken: "xoxb",
      appToken: "xapp",
    });
    assert.equal(slackConfigFromEnv({ SLACK_BOT_TOKEN: "xoxb" }), null);
  });

  it("http では署名の秘密が要り、ポートと待ち受けアドレスに既定値がある", () => {
    const env = { SLACK_MODE: "http", SLACK_BOT_TOKEN: "xoxb", SLACK_SIGNING_SECRET: "s" };
    assert.deepEqual(slackConfigFromEnv(env), {
      mode: "http",
      botToken: "xoxb",
      signingSecret: "s",
      port: 3001,
      host: "0.0.0.0",
    });
    assert.equal(slackConfigFromEnv({ ...env, SLACK_SIGNING_SECRET: "" }), null);
    assert.equal(slackConfigFromEnv({ ...env, SLACK_PORT: "8080" })?.mode, "http");
  });

  it("つなぎ方やポートの書き間違いは起動を止める", () => {
    assert.throws(() => slackConfigFromEnv({ SLACK_MODE: "https" }), /socket か http/);
    assert.throws(
      () =>
        slackConfigFromEnv({
          SLACK_MODE: "http",
          SLACK_BOT_TOKEN: "x",
          SLACK_SIGNING_SECRET: "s",
          SLACK_PORT: "abc",
        }),
      /ポート番号/,
    );
  });
});
