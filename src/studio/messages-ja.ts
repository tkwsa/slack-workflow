import type { Messages } from "./messages.ts";
import { EDIT_MESSAGES } from "./messages-edit.ts";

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
  ...EDIT_MESSAGES.ja,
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
  noRuns: "まだ実行していない",
  nextRun(time) {
    return `次回 ${time}`;
  },
  workflows: "ワークフロー",
  newWorkflow: "新しいワークフロー",
  readOnlyNote:
    "読み取り専用の画面。定義の変更はリポジトリ（PR）で行う。テスト実行で変えられるのはトリガー入力だけ。",
  testRunNoteReadOnly:
    "テスト実行は保存されている定義で動かす。slack.post は投稿せず、投稿内容だけを表示する。wait は待たない。http は GET だけ送り、ほかは送らない（sendInTest: true のステップは送る）。送らなかった http の出力は中身が空なので、それを読む後ろのステップは本番と違う結果になりうる。llm は実際にリクエストする。",
  recentRuns: "直近の実行",
  definition: "定義（YAML）",
  testInput: "テスト用のトリガー入力（JSON）",
  testRunNote:
    "テスト実行は保存前の定義で動かす。slack.post は投稿せず、投稿内容だけを表示する。wait は待たない。http は GET だけ送り、ほかは送らない（sendInTest: true のステップは送る）。送らなかった http の出力は中身が空なので、それを読む後ろのステップは本番と違う結果になりうる。llm は実際にリクエストする。",
  create: "作成",
  save: "保存",
  testRun: "テスト実行",
  notFound: "見つからない",
  saved: "保存した",
  payloadNotObject: "トリガー入力は JSON のオブジェクトにする",
  invalidDefinition: "定義エラー",
  graph: "グラフ",
  testResult: "テスト結果",
  running: "実行中…",
  unsaved: "未保存の変更あり",
  valid: "正しい定義",
  staleGraph: "定義にエラーがあるので、最後に正しかったときのグラフを出している",
  pickWorkflow: "左の一覧からワークフローを選ぶか、新しく作る",
  requestFailed(status) {
    return `サーバーへの依頼に失敗した（${status}）`;
  },
  newWorkflowSource: NEW_WORKFLOW_SOURCE,
};
