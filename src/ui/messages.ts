import { html } from "hono/html";
import type { SkipCause } from "../workflow/engine.ts";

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

const ja: Messages = {
  lang: "ja",
  dateLocale: "ja-JP",
  slackStatus(connected) {
    return `Slack: ${connected ? "接続中" : "未接続（画面とテスト実行のみ）"}`;
  },
  command(command) {
    return `コマンド ${command}`;
  },
  message(pattern) {
    return `メッセージ /${pattern}/`;
  },
  mention(pattern) {
    return pattern === undefined ? "メンション" : `メンション /${pattern}/`;
  },
  schedule(cron, timezone) {
    return `定期実行 ${cron}${timezone === undefined ? "" : ` (${timezone})`}`;
  },
  and: " かつ ",
  or: " または ",
  triggerChannel: "（トリガーのチャンネル）",
  replyInThread: "トリガーのスレッドに返信",
  filterCondition: "通す条件",
  iterations(count) {
    return `要素ごとの結果（${count} 件）`;
  },
  iterationIndex(index) {
    return `${index} 件目`;
  },
  calls(count) {
    return `呼んだワークフローの結果（${count} ステップ）`;
  },
  now: "（今）",
  listItem: "（要素そのもの）",
  runMode(mode) {
    return mode === "test" ? "テスト（Slack へ投稿せず、GET 以外の http は送らない）" : "本番";
  },
  stoppedBy(stepId) {
    return `${stepId} で止まった`;
  },
  onError: "失敗したとき（onError）",
  skipCause(cause) {
    switch (cause.kind) {
      case "previous-failed":
        return "前のステップが失敗した";
      case "stopped":
        return `${cause.by} で止まった`;
      case "condition-false":
        return "if の条件を満たさない";
    }
  },
  triggerInput: "トリガー入力",
  stepHeaders: ["ステップ", "状態", "時間", "入出力"],
  noRuns: "まだ実行していない",
  runHeaders: ["時刻", "ワークフロー", "種別", "状態"],
  nextRun(time) {
    return `次回 ${time}`;
  },
  workflows: "ワークフロー",
  newWorkflow: "新しいワークフロー",
  readOnlyNote:
    "読み取り専用の画面。定義の変更はリポジトリ（PR）で行う。テスト実行で変えられるのはトリガー入力だけ。",
  readOnly: "読み取り専用の画面では、定義を作成・保存できない",
  testRunNoteReadOnly:
    "テスト実行は保存されている定義で動かす。slack.post は投稿せず、投稿内容だけを表示する。wait は待たない。http は GET だけ送り、ほかは送らない（sendInTest: true のステップは送る）。送らなかった http の出力は中身が空なので、それを読む後ろのステップは本番と違う結果になりうる。llm は実際にリクエストする。",
  workflowHeaders: ["id", "名前", "トリガー", "ステップ"],
  definitionError(errors) {
    return `定義エラー: ${errors.join(" / ")}`;
  },
  recentRuns: "直近の実行",
  definition: "定義（YAML）",
  testInput: "テスト用のトリガー入力（JSON）",
  testRunNote:
    "テスト実行は保存前の定義で動かす。slack.post は投稿せず、投稿内容だけを表示する。wait は待たない。http は GET だけ送り、ほかは送らない（sendInTest: true のステップは送る）。送らなかった http の出力は中身が空なので、それを読む後ろのステップは本番と違う結果になりうる。llm は実際にリクエストする。",
  create: "作成",
  save: "保存",
  testRun: "テスト実行",
  testResult: "テスト結果",
  runTitle(workflowName) {
    return `実行 ${workflowName}`;
  },
  runHeading(workflowLink) {
    return html`${workflowLink} の実行`;
  },
  notFound: "見つからない",
  notFoundBody(backLink) {
    return html`見つからない。${backLink("一覧へ戻る")}`;
  },
  saved: "保存した",
  payloadNotObject: "トリガー入力は JSON のオブジェクトにする",
  newWorkflowSource: `id: my-workflow
name: 新しいワークフロー
description: hello に返事をする
trigger:
  type: message
  pattern: hello
steps:
  - id: reply
    type: slack.post
    text: "<@{{ trigger.user }}> こんにちは"
    thread: true
`,
};

const en: Messages = {
  lang: "en",
  dateLocale: "en-US",
  slackStatus(connected) {
    return `Slack: ${connected ? "connected" : "not connected (UI and test runs only)"}`;
  },
  command(command) {
    return `Command ${command}`;
  },
  message(pattern) {
    return `Message /${pattern}/`;
  },
  mention(pattern) {
    return pattern === undefined ? "Mention" : `Mention /${pattern}/`;
  },
  schedule(cron, timezone) {
    return `Schedule ${cron}${timezone === undefined ? "" : ` (${timezone})`}`;
  },
  and: " and ",
  or: " or ",
  triggerChannel: "(the trigger's channel)",
  replyInThread: "Reply in the trigger's thread",
  filterCondition: "pass when",
  iterations(count) {
    return `Results per item (${count})`;
  },
  iterationIndex(index) {
    return `Item ${index}`;
  },
  calls(count) {
    return `Results of the called workflow (${count} steps)`;
  },
  now: "(now)",
  listItem: "(the item itself)",
  runMode(mode) {
    return mode === "test" ? "Test (no Slack posts, only GET http requests)" : "Live";
  },
  stoppedBy(stepId) {
    return `Stopped at ${stepId}`;
  },
  onError: "When a step fails (onError)",
  skipCause(cause) {
    switch (cause.kind) {
      case "previous-failed":
        return "An earlier step failed";
      case "stopped":
        return `Stopped at ${cause.by}`;
      case "condition-false":
        return "The if condition is false";
    }
  },
  triggerInput: "Trigger input",
  stepHeaders: ["Step", "Status", "Time", "Input / output"],
  noRuns: "No runs yet",
  runHeaders: ["Time", "Workflow", "Kind", "Status"],
  nextRun(time) {
    return `next ${time}`;
  },
  workflows: "Workflows",
  newWorkflow: "New workflow",
  readOnlyNote:
    "This UI is read-only. Change definitions in the repository (by pull request). Test runs can change only the trigger input.",
  readOnly: "Definitions can't be created or saved in the read-only UI",
  testRunNoteReadOnly:
    "Test runs use the saved definition. slack.post shows the message instead of posting it, and wait doesn't wait. http sends only GET requests unless a step sets sendInTest: true; steps that read an unsent request get an empty result, so they may behave differently than in a live run. llm makes real requests.",
  workflowHeaders: ["id", "Name", "Trigger", "Steps"],
  definitionError(errors) {
    return `Invalid definition: ${errors.join(" / ")}`;
  },
  recentRuns: "Recent runs",
  definition: "Definition (YAML)",
  testInput: "Trigger input for test runs (JSON)",
  testRunNote:
    "Test runs use the unsaved definition. slack.post shows the message instead of posting it, and wait doesn't wait. http sends only GET requests unless a step sets sendInTest: true; steps that read an unsent request get an empty result, so they may behave differently than in a live run. llm makes real requests.",
  create: "Create",
  save: "Save",
  testRun: "Test run",
  testResult: "Test result",
  runTitle(workflowName) {
    return `Run of ${workflowName}`;
  },
  runHeading(workflowLink) {
    return html`Run of ${workflowLink}`;
  },
  notFound: "Not found",
  notFoundBody(backLink) {
    return html`Not found. ${backLink("Back to the list")}`;
  },
  saved: "Saved",
  payloadNotObject: "The trigger input must be a JSON object",
  newWorkflowSource: `id: my-workflow
name: New workflow
description: Reply to hello
trigger:
  type: message
  pattern: hello
steps:
  - id: reply
    type: slack.post
    text: "Hi <@{{ trigger.user }}>"
    thread: true
`,
};

export const MESSAGES: Record<Locale, Messages> = { ja, en };
