import { Cron } from "croner";
// 名前空間で読むと、使わない部分（各言語のエラー文など）をデモのバンドルから落とせる
import * as z from "zod";

const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

/** ワークフロー id はファイル名にも使うので、この形だけを許す */
export function isWorkflowId(value: string): boolean {
  return ID_PATTERN.test(value);
}

function isValidRegExp(pattern: string): boolean {
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}

export function isValidCron(expression: string, timezone: string | undefined): boolean {
  try {
    // croner は不正なタイムゾーンを登録時には弾かないので、先に確かめる
    if (timezone !== undefined && !isValidTimeZone(timezone)) {
      return false;
    }
    new Cron(expression, { paused: true, timezone }).stop();
    return true;
  } catch {
    return false;
  }
}

export function isValidTimeZone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

export const regExpPattern = z.string().min(1).refine(isValidRegExp, "正規表現として不正");

export const idSchema = z.string().regex(ID_PATTERN, "英小文字・数字・ハイフンにする");

/** 要素の中を指すドット区切りのパス（`user.name` など） */
export const pathSchema = z
  .string()
  .regex(/^[\w-]+(\.[\w-]+)*$/, "ドット区切りのパスにする（user.name など）");
