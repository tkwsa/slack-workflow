import { isMap } from "yaml";
import { open, print, seqAt, toKeys } from "./yaml-document.ts";

/** ステップの項目を書き換える。value が undefined なら項目を消す */
export function setStepField(
  source: string,
  path: string,
  key: string,
  value: unknown,
): string | null {
  const document = open(source);
  if (document === null || !isMap(document.getIn(toKeys(path), true))) {
    return null;
  }
  const keys = [...toKeys(path), key];
  if (value === undefined) {
    document.deleteIn(keys);
  } else {
    document.setIn(keys, document.createNode(value));
  }
  return print(document);
}

/** ステップの、読み込む前の値（zod で変換する前の形）。フォームに出すのに使う */
export function rawStep(source: string, path: string): Record<string, unknown> | null {
  const document = open(source);
  const node = document?.getIn(toKeys(path), true);
  return isMap(node) && document !== null ? (node.toJS(document) as Record<string, unknown>) : null;
}

/** 列のステップの数。列が無ければ 0 */
export function seqLength(source: string, seq: string): number {
  const document = open(source);
  return (document === null ? null : seqAt(document, seq, false))?.items.length ?? 0;
}
