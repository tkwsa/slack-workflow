// 起動時の設定と、そのために読む環境変数。書き間違いは起動を止めて知らせる
import { resolve } from "node:path";

export const PORT = Number(process.env.PORT ?? "3000");
// 画面に認証が無いので、既定では手元からしか開けないようにする
export const HOST = process.env.HOST ?? "127.0.0.1";
export const WORKFLOWS_DIR = resolve(process.env.WORKFLOWS_DIR ?? "workflows");
// 停止の合図から実行中のワークフローを待つ時間（Cloud Run は SIGTERM から 10 秒で強制終了する）
export const SHUTDOWN_GRACE_MS = 8000;

/** 画面を開いてよい Host ヘッダー。手元の名前に、待ち受けるホストを足す */
export function allowedHosts(host: string, port: number): string[] {
  const local = [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`];
  return local.includes(`${host}:${port}`) ? local : [...local, `${host}:${port}`];
}

/** 未設定なら undefined（使う側の既定値になる）。正の整数でなければ起動を止める（上限の書き間違いで青天井にしない） */
export function positiveIntEnv(name: string): number | undefined {
  const raw = process.env[name];
  if (raw === undefined || raw === "") {
    return undefined;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} は正の整数にする（${raw}）`);
  }
  return value;
}

/** 未設定なら false。true / false 以外は起動を止める（書き間違いで編集できる画面にしない） */
export function booleanEnv(name: string): boolean {
  const raw = process.env[name] ?? "";
  if (raw === "" || raw === "false") {
    return false;
  }
  if (raw === "true") {
    return true;
  }
  throw new Error(`${name} は true か false にする（${raw}）`);
}

// ワークフローから引ける環境変数。Slack のトークンなどを引けないよう、接頭辞で絞る
const WORKFLOW_ENV_PREFIX = "WF_";

/** ワークフローのテンプレートから `{{ env.NAME }}` で引ける環境変数 */
export function workflowEnv(env: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).flatMap(function ([key, value]) {
      return key.startsWith(WORKFLOW_ENV_PREFIX) && value !== undefined ? [[key, value]] : [];
    }),
  );
}
