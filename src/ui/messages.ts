import type { html } from "hono/html";
import type { SkipCause } from "../workflow/engine.ts";
import { en } from "./messages-en.ts";
import { ja } from "./messages-ja.ts";

export type Html = ReturnType<typeof html>;

export type Locale = "ja" | "en";

/** 画面の文言。エンジンが返すエラー文やスキップの理由は含まない（日本語のまま出る） */
export type Messages = {
  lang: Locale;
  dateLocale: string;
  slackStatus: (connected: boolean) => string;
  command: (command: string) => string;
  message: (pattern: string) => string;
  mention: (pattern: string | undefined) => string;
  schedule: (cron: string, timezone: string | undefined) => string;
  and: string;
  or: string;
  triggerChannel: string;
  replyInThread: string;
  filterCondition: string;
  iterations: (count: number) => string;
  iterationIndex: (index: number) => string;
  calls: (count: number) => string;
  now: string;
  listItem: string;
  runMode: (mode: "live" | "test") => string;
  stoppedBy: (stepId: string) => string;
  onError: string;
  skipCause: (cause: SkipCause) => string;
  triggerInput: string;
  stepHeaders: [string, string, string, string];
  noRuns: string;
  runHeaders: [string, string, string, string];
  nextRun: (time: string) => string;
  workflows: string;
  newWorkflow: string;
  readOnlyNote: string;
  readOnly: string;
  testRunNoteReadOnly: string;
  workflowHeaders: [string, string, string, string];
  definitionError: (errors: string[]) => string;
  recentRuns: string;
  definition: string;
  testInput: string;
  testRunNote: string;
  create: string;
  save: string;
  testRun: string;
  testResult: string;
  runTitle: (workflowName: string) => string;
  runHeading: (workflowLink: Html) => Html;
  notFound: string;
  notFoundBody: (backLink: (label: string) => Html) => Html;
  saved: string;
  payloadNotObject: string;
  /** 新規作成画面に最初から入れておく定義 */
  newWorkflowSource: string;
};

export const MESSAGES: Record<Locale, Messages> = { ja, en };
