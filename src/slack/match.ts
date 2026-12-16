import type { Workflow } from "../workflow/schema.ts";

/** スラッシュコマンド名が一致するワークフロー */
export function matchCommand(workflows: Workflow[], command: string): Workflow[] {
  return workflows.filter(function (workflow) {
    return workflow.trigger.type === "command" && workflow.trigger.command === command;
  });
}

/** pattern（正規表現）がメッセージ本文に当たるワークフロー。bot の投稿なら bots: true のものだけ */
export function matchMessage(workflows: Workflow[], text: string, fromBot = false): Workflow[] {
  return workflows.filter(function (workflow) {
    return (
      workflow.trigger.type === "message" &&
      (!fromBot || workflow.trigger.bots) &&
      new RegExp(workflow.trigger.pattern).test(text)
    );
  });
}

/** メンション本文に当たるワークフロー。pattern が無ければすべてのメンションに当たる */
export function matchMention(workflows: Workflow[], text: string, fromBot = false): Workflow[] {
  return workflows.filter(function (workflow) {
    return (
      workflow.trigger.type === "mention" &&
      (!fromBot || workflow.trigger.bots) &&
      (workflow.trigger.pattern === undefined || new RegExp(workflow.trigger.pattern).test(text))
    );
  });
}

/**
 * tasuki 自身の投稿か。自分の投稿で起動すると無限ループになるので、常に捨てる。
 * 自分の bot id が分からないときは、安全のため bot の投稿をすべて自分のものとみなす
 */
export function isOwnPost(
  post: { botId?: string | undefined; user?: string | undefined },
  self: { botId?: string | undefined; botUserId?: string | undefined },
): boolean {
  return (
    (post.botId !== undefined && (self.botId === undefined || post.botId === self.botId)) ||
    (post.user !== undefined && post.user === self.botUserId)
  );
}

/**
 * bot の投稿で起動する回数を、ワークフローとチャンネルの組ごとに window の間 max 回までにする。
 * bots: true のワークフローが Webhook や別の bot 経由で同じチャンネルに投稿すると、
 * 自分の投稿としては捨てられずにループするので、ここで止める
 */
export function createBotRateLimit({ max, windowMs }: { max: number; windowMs: number }) {
  const recent = new Map<string, number[]>();
  return function (key: string, now: number): boolean {
    const times = (recent.get(key) ?? []).filter(function (time) {
      return now - time < windowMs;
    });
    const allowed = times.length < max;
    if (allowed) {
      times.push(now);
    }
    recent.set(key, times);
    return allowed;
  };
}

type AttachmentText = { pretext?: string; title?: string; text?: string; fallback?: string };

/**
 * 本文と添付（attachments）の文をつなげる。監視ツールのアラートは本文が空で、
 * 添付にだけ中身があることが多いので、pattern はこの文に当てる
 */
export function messageText(message: { text?: string; attachments?: AttachmentText[] }): string {
  return [
    message.text,
    ...(message.attachments ?? []).flatMap(function (attachment) {
      return [attachment.pretext, attachment.title, attachment.text || attachment.fallback];
    }),
  ]
    .filter(function (part): part is string {
      return part !== undefined && part !== "";
    })
    .join("\n");
}

/** `<@U0123> 調べて` の先頭のメンションを外す */
export function stripMention(text: string): string {
  return text.replace(/^\s*<@[A-Z0-9]+>\s*/, "");
}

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
