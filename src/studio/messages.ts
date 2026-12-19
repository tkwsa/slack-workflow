import type { Locale } from "../ui/routes-deps.ts";
import type { SkipCause } from "../workflow/engine.ts";
import type { EditMessages } from "./messages-edit.ts";
import { en } from "./messages-en.ts";
import { ja } from "./messages-ja.ts";

export type { Locale };

/** 画面の文言。エンジンが返すエラー文は含まない（日本語のまま出る） */
export type Messages = EditMessages & {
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
  now: string;
  listItem: string;
  iterations: (count: number) => string;
  iterationIndex: (index: number) => string;
  calls: (count: number) => string;
  runMode: (mode: "live" | "test") => string;
  stoppedBy: (stepId: string) => string;
  onError: string;
  skipCause: (cause: SkipCause) => string;
  triggerInput: string;
  noRuns: string;
  nextRun: (time: string) => string;
  workflows: string;
  newWorkflow: string;
  readOnlyNote: string;
  testRunNote: string;
  testRunNoteReadOnly: string;
  invalidDefinition: string;
  recentRuns: string;
  definition: string;
  graph: string;
  testInput: string;
  testResult: string;
  create: string;
  save: string;
  testRun: string;
  running: string;
  saved: string;
  unsaved: string;
  valid: string;
  staleGraph: string;
  notFound: string;
  pickWorkflow: string;
  payloadNotObject: string;
  requestFailed: (status: number) => string;
  /** 新規作成で最初から入れておく定義 */
  newWorkflowSource: string;
};

export const MESSAGES: Record<Locale, Messages> = { ja, en };
