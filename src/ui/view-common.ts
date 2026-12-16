import type { RunResult } from "../workflow/engine.ts";
import type { Messages } from "./messages.ts";

/** 画面を描くときの共通の前提。readOnly なら、作成・保存の操作を出さず、定義は読むだけにする */
export type ViewContext = { t: Messages; readOnly: boolean };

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

export type EditorState = {
  source: string;
  payload: string;
  errors?: string[];
  notice?: string;
  testRun?: RunResult;
};
