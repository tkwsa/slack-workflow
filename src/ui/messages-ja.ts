import { html } from "hono/html";
import type { Messages } from "./messages.ts";

/** 新規作成画面に最初から入れておく定義 */
const NEW_WORKFLOW_SOURCE = `id: my-workflow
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
`;

export const ja: Messages = {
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
  newWorkflowSource: NEW_WORKFLOW_SOURCE,
};
