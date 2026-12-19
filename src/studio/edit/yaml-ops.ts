/**
 * 画面の操作を YAML に書き戻す。元の文書を Document（AST）として読んで直し、触っていない所の
 * コメント・書式・引用符を残す。path はグラフのノードと同じ形（`steps.0`、`steps.2.steps.1`）。
 * 文書が読めないとき・path が指す先が無いときは null を返す（画面は操作を止める）
 */
import { isMap, isSeq } from "yaml";
import { open, print, seqAt, splitPath } from "./yaml-document.ts";

/** 書き換えた文書と、操作したステップの書き換え後の path（画面はそれを選ぶ） */
export type Edited = { source: string; path: string };

/** 列の index の位置にステップを足す（列が無ければ作る。index が長さを超えれば末尾） */
export function insertStep(
  source: string,
  seq: string,
  index: number,
  step: object,
): Edited | null {
  const document = open(source);
  const items = document === null ? null : seqAt(document, seq, true);
  if (document === null || items === null) {
    return null;
  }
  const at = Math.min(Math.max(index, 0), items.items.length);
  items.items.splice(at, 0, document.createNode(step));
  return { source: print(document), path: `${seq}.${at}` };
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

/** 同じ列の中でステップを移す。toIndex は移したあとの位置で、列の外なら何もしない */
export function moveStep(source: string, path: string, toIndex: number): Edited | null {
  const document = open(source);
  const { seq, index } = splitPath(path);
  const items = document === null ? null : seqAt(document, seq, false);
  const node = items?.items[index];
  if (document === null || items === null || node === undefined) {
    return null;
  }
  if (toIndex < 0 || toIndex >= items.items.length || toIndex === index) {
    return null;
  }
  items.items.splice(index, 1);
  items.items.splice(toIndex, 0, node);
  return { source: print(document), path: `${seq}.${toIndex}` };
}

/**
 * ステップを複製してすぐ後ろに置く。id は rename で付け直す（loop なら中のステップの id も。
 * id は loop の中も含めて全体で重ねられないため）
 */
export function duplicateStep(
  source: string,
  path: string,
  rename: (id: unknown) => string,
): Edited | null {
  const document = open(source);
  const { seq, index } = splitPath(path);
  const items = document === null ? null : seqAt(document, seq, false);
  const node = items?.items[index];
  if (document === null || items === null || !isMap(node)) {
    return null;
  }
  const copy = node.clone();
  copy.set("id", rename(copy.get("id")));
  const inner = copy.get("steps", true);
  for (const step of isSeq(inner) ? inner.items : []) {
    if (isMap(step)) {
      step.set("id", rename(step.get("id")));
    }
  }
  items.items.splice(index + 1, 0, copy);
  return { source: print(document), path: `${seq}.${index + 1}` };
}
