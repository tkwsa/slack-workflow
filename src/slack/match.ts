import type { Workflow } from "../workflow/schema.ts";

/** スラッシュコマンド名が一致するワークフロー */
export const matchCommand = (workflows: Workflow[], command: string): Workflow[] =>
  workflows.filter(
    (workflow) => workflow.trigger.type === "command" && workflow.trigger.command === command,
  );

/** pattern（正規表現）がメッセージ本文に当たるワークフロー。bot の投稿なら bots: true のものだけ */
export const matchMessage = (workflows: Workflow[], text: string, fromBot = false): Workflow[] =>
  workflows.filter(
    (workflow) =>
      workflow.trigger.type === "message" &&
      (!fromBot || workflow.trigger.bots) &&
      new RegExp(workflow.trigger.pattern).test(text),
  );

/** メンション本文に当たるワークフロー。pattern が無ければすべてのメンションに当たる */
export const matchMention = (workflows: Workflow[], text: string, fromBot = false): Workflow[] =>
  workflows.filter(
    (workflow) =>
      workflow.trigger.type === "mention" &&
      (!fromBot || workflow.trigger.bots) &&
      (workflow.trigger.pattern === undefined || new RegExp(workflow.trigger.pattern).test(text)),
  );

/**
 * tasuki 自身の投稿か。自分の投稿で起動すると無限ループになるので、常に捨てる。
 * 自分の bot id が分からないときは、安全のため bot の投稿をすべて自分のものとみなす
 */
export const isOwnPost = (
  post: { botId?: string | undefined; user?: string | undefined },
  self: { botId?: string | undefined; botUserId?: string | undefined },
): boolean =>
  (post.botId !== undefined && (self.botId === undefined || post.botId === self.botId)) ||
  (post.user !== undefined && post.user === self.botUserId);

/**
 * bot の投稿で起動する回数を、ワークフローとチャンネルの組ごとに window の間 max 回までにする。
 * bots: true のワークフローが Webhook や別の bot 経由で同じチャンネルに投稿すると、
 * 自分の投稿としては捨てられずにループするので、ここで止める
 */
export const createBotRateLimit = ({ max, windowMs }: { max: number; windowMs: number }) => {
  const recent = new Map<string, number[]>();
  return (key: string, now: number): boolean => {
    const times = (recent.get(key) ?? []).filter((time) => now - time < windowMs);
    const allowed = times.length < max;
    if (allowed) times.push(now);
    recent.set(key, times);
    return allowed;
  };
};

type AttachmentText = { pretext?: string; title?: string; text?: string; fallback?: string };

/**
 * 本文と添付（attachments）の文をつなげる。監視ツールのアラートは本文が空で、
 * 添付にだけ中身があることが多いので、pattern はこの文に当てる
 */
export const messageText = (message: { text?: string; attachments?: AttachmentText[] }): string =>
  [
    message.text,
    ...(message.attachments ?? []).flatMap((attachment) => [
      attachment.pretext,
      attachment.title,
      attachment.text || attachment.fallback,
    ]),
  ]
    .filter((part): part is string => part !== undefined && part !== "")
    .join("\n");

/** `<@U0123> 調べて` の先頭のメンションを外す */
export const stripMention = (text: string): string => text.replace(/^\s*<@[A-Z0-9]+>\s*/, "");
