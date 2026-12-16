import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { slackConfigFromEnv } from "../src/slack/config.ts";
import { isDuplicateDelivery } from "../src/slack/match.ts";

describe("slackConfigFromEnv", () => {
  it("既定は Socket Mode で、足りない環境変数の名前を返す", () => {
    assert.deepEqual(slackConfigFromEnv({ SLACK_BOT_TOKEN: "xoxb", SLACK_APP_TOKEN: "xapp" }), {
      ok: true,
      config: { mode: "socket", botToken: "xoxb", appToken: "xapp" },
    });
    assert.deepEqual(slackConfigFromEnv({ SLACK_BOT_TOKEN: "xoxb" }), {
      ok: false,
      missing: ["SLACK_APP_TOKEN"],
    });
  });

  it("http では署名の秘密が要り、ポートと待ち受けアドレスに既定値がある", () => {
    const env = { SLACK_MODE: "http", SLACK_BOT_TOKEN: "xoxb", SLACK_SIGNING_SECRET: "s" };
    assert.deepEqual(slackConfigFromEnv(env), {
      ok: true,
      config: { mode: "http", botToken: "xoxb", signingSecret: "s", port: 3001, host: "0.0.0.0" },
    });
    assert.deepEqual(slackConfigFromEnv({ ...env, SLACK_SIGNING_SECRET: "" }), {
      ok: false,
      missing: ["SLACK_SIGNING_SECRET"],
    });
  });

  it("つなぎ方やポートの書き間違い、画面とのポートの衝突は起動を止める", () => {
    const env = { SLACK_MODE: "http", SLACK_BOT_TOKEN: "x", SLACK_SIGNING_SECRET: "s" };
    assert.throws(() => slackConfigFromEnv({ SLACK_MODE: "https" }), /socket か http/);
    assert.throws(() => slackConfigFromEnv({ ...env, SLACK_PORT: "abc" }), /ポート番号/);
    assert.throws(() => slackConfigFromEnv({ ...env, SLACK_PORT: "3000" }), /PORT と別/);
    assert.throws(
      () => slackConfigFromEnv({ ...env, SLACK_PORT: "8080", PORT: "8080" }),
      /PORT と別/,
    );
  });
});

describe("isDuplicateDelivery", () => {
  it("応答が遅れた送り直しだけを捨てる", () => {
    assert.equal(isDuplicateDelivery(undefined, undefined), false);
    assert.equal(isDuplicateDelivery(0, undefined), false);
    assert.equal(isDuplicateDelivery(1, "http_timeout"), true);
    assert.equal(isDuplicateDelivery(1, "http_error"), false);
    assert.equal(isDuplicateDelivery(2, "connection_failed"), false);
  });
});
