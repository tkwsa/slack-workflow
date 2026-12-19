import type { Messages } from "./messages.ts";

/** グラフのノードや結果に並べる「名前と値」の 1 組 */
export type Field = [string, string];

export function formatJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

/** 値があるときだけ項目にする */
export function opt(key: string, value: string | undefined): Field[] {
  return value === undefined ? [] : [[key, value]];
}

export function formatTime(t: Messages, time: string | Date): string {
  return new Date(time).toLocaleString(t.dateLocale, { hour12: false });
}
