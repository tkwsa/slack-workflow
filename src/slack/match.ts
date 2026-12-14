import type { Workflow } from "../workflow/schema.ts";

/** スラッシュコマンド名が一致するワークフロー */
export const matchCommand = (workflows: Workflow[], command: string): Workflow[] =>
  workflows.filter(
    (workflow) => workflow.trigger.type === "command" && workflow.trigger.command === command,
  );

/** pattern（正規表現）がメッセージ本文に当たるワークフロー */
export const matchMessage = (workflows: Workflow[], text: string): Workflow[] =>
  workflows.filter(
    (workflow) =>
      workflow.trigger.type === "message" && new RegExp(workflow.trigger.pattern).test(text),
  );

/** メンション本文に当たるワークフロー。pattern が無ければすべてのメンションに当たる */
export const matchMention = (workflows: Workflow[], text: string): Workflow[] =>
  workflows.filter(
    (workflow) =>
      workflow.trigger.type === "mention" &&
      (workflow.trigger.pattern === undefined || new RegExp(workflow.trigger.pattern).test(text)),
  );

/** `<@U0123> 調べて` の先頭のメンションを外す */
export const stripMention = (text: string): string => text.replace(/^\s*<@[A-Z0-9]+>\s*/, "");
