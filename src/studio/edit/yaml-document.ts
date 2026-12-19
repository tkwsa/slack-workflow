import { type Document, isMap, isSeq, parseDocument, type YAMLSeq } from "yaml";

/** path（`steps.2.steps.0`）を Document のキーの並びにした形 */
export type Keys = (string | number)[];

export function toKeys(path: string): Keys {
  return path.split(".").map(function (part) {
    return /^\d+$/.test(part) ? Number(part) : part;
  });
}

/** 折り返しを入れない（長い文字列が勝手に複数行に変わらないように） */
export function print(document: Document): string {
  return document.toString({ lineWidth: 0 });
}

export function open(source: string): Document | null {
  const document = parseDocument(source);
  return document.errors.length === 0 && isMap(document.contents) ? document : null;
}

/** path（`steps.2`）を、入れ物の列（`steps`）と位置（2）に分ける */
export function splitPath(path: string): { seq: string; index: number } {
  const dot = path.lastIndexOf(".");
  return { seq: path.slice(0, dot), index: Number(path.slice(dot + 1)) };
}

export function seqAt(document: Document, seq: string, create: boolean): YAMLSeq | null {
  const node = document.getIn(toKeys(seq), true);
  if (isSeq(node)) {
    return node;
  }
  if (!create || node !== undefined) {
    return null;
  }
  document.setIn(toKeys(seq), document.createNode([]));
  const created = document.getIn(toKeys(seq), true);
  return isSeq(created) ? created : null;
}
