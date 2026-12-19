import type { Trigger } from "../workflow/schema.ts";
import { type Field, opt } from "./format.ts";
import type { Messages } from "./messages.ts";

export function describeTrigger(t: Messages, trigger: Trigger): string {
  switch (trigger.type) {
    case "command":
      return t.command(trigger.command);
    case "message":
      return t.message(trigger.pattern);
    case "mention":
      return t.mention(trigger.pattern);
    case "schedule":
      return t.schedule(trigger.cron, trigger.timezone);
  }
}

/** グラフのトリガーのノードに並べる項目 */
export function triggerFields(trigger: Trigger): Field[] {
  switch (trigger.type) {
    case "schedule":
      return [["channel", trigger.channel]];
    case "message":
    case "mention":
      return opt("bots", trigger.bots ? "true" : undefined);
    case "command":
      return [];
  }
}
