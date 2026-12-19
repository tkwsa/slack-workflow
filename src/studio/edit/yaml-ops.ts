import { isMap } from "yaml";
import { open, print, seqAt, splitPath } from "./yaml-document.ts";

export { splitPath };

/**
 * 画面の操作を YAML に書き戻す。元の文書を Document（AST）として読んで直し、触っていない所の
 * コメント・書式・引用符を残す。path はグラフのノードと同じ形（`steps.0`、`steps.2.steps.1`）。
 * 文書が読めないとき・path が指す先が無いときは null を返す（画面は操作を止める）
 */
/** 列の index の位置にステップを足す（列が無ければ作る） */
export function insertStep(
  source: string,
  seq: string,
  index: number,
  step: object,
): string | null {
  const document = open(source);
  const items = document === null ? null : seqAt(document, seq, true);
  if (document === null || items === null) {
    return null;
  }
  items.items.splice(
    Math.min(Math.max(index, 0), items.items.length),
    0,
    document.createNode(step),
  );
  return print(document);
}

/** ステップを消す。onError が空になったら onError ごと消す */
export function removeStep(source: string, path: string): string | null {
  const document = open(source);
  const { seq, index } = splitPath(path);
  const items = document === null ? null : seqAt(document, seq, false);
  if (document === null || items === null || items.items[index] === undefined) {
    return null;
  }
  items.items.splice(index, 1);
  if (seq === "onError" && items.items.length === 0) {
    document.deleteIn(["onError"]);
  }
  return print(document);
}

/** ステップを別の位置（同じ列でも別の列でも）へ移す。toIndex は移す前の列での位置 */
export function moveStep(
  source: string,
  path: string,
  toSeq: string,
  toIndex: number,
): string | null {
  const document = open(source);
  const { seq, index } = splitPath(path);
  const from = document === null ? null : seqAt(document, seq, false);
  const to = document === null ? null : seqAt(document, toSeq, true);
  const node = from?.items[index];
  // 列の外（先頭より前・末尾より後ろ）へは移さない
  if (document === null || from === null || to === null || node === undefined) {
    return null;
  }
  if (toIndex < 0 || toIndex > to.items.length) {
    return null;
  }
  from.items.splice(index, 1);
  const target = from === to && index < toIndex ? toIndex - 1 : toIndex;
  to.items.splice(Math.min(Math.max(target, 0), to.items.length), 0, node);
  return print(document);
}

/** ステップを複製してすぐ後ろに置く。id は newId に変える */
export function duplicateStep(source: string, path: string, newId: string): string | null {
  const document = open(source);
  const { seq, index } = splitPath(path);
  const items = document === null ? null : seqAt(document, seq, false);
  const node = items?.items[index];
  if (document === null || items === null || !isMap(node)) {
    return null;
  }
  const copy = node.clone();
  copy.set("id", newId);
  items.items.splice(index + 1, 0, copy);
  return print(document);
}
