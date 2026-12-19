import type { ScheduledJob } from "../scheduler.ts";
import type { RunHistory } from "../workflow/history.ts";
import type { Runner } from "../workflow/runner.ts";
import type { WorkflowStore } from "../workflow/store.ts";
/** 画面の言語 */
export type Locale = "ja" | "en";

export type UiRoutesDeps = {
  store: WorkflowStore;
  history: RunHistory;
  run: Runner;
  jobs: () => ScheduledJob[];
  /** 画面を出す時点で Slack につながっているか（接続は画面の起動を待たずに進む） */
  slackConnected: () => boolean;
  /** 画面の言語。省略時は日本語 */
  locale?: Locale;
  /** 編集画面に出す、テスト実行で何が実際に起きるかの説明。省略時はサーバーでの動き */
  testRunNote?: string;
  /**
   * 読み取り専用にする。定義の作成・保存を受け付けず、テスト実行は保存されている定義で動かす
   * （送られた定義で動かすと、画面から任意の定義を実行できてしまうため）
   */
  readOnly?: boolean;
};
