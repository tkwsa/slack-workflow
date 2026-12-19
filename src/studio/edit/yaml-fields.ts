import { isMap, isScalar } from "yaml";
import { open, print, toKeys } from "./yaml-document.ts";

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
  const current = document.getIn(keys, true);
  if (value === undefined) {
    document.deleteIn(keys);
  } else if (isScalar(current) && (value === null || typeof value !== "object")) {
    // 値だけを変え、行末のコメントや引用符の種類は残す
    current.value = value;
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

/**
 * ステップの種類を変える。id と if は残し、ほかの項目を消して fields を入れる
 * （同じ Map の上で直すので、id や if に付いたコメントは残る）
 */
export function setStepType(
  source: string,
  path: string,
  fields: Record<string, unknown>,
): string | null {
  const document = open(source);
  const node = document?.getIn(toKeys(path), true);
  if (document === null || !isMap(node)) {
    return null;
  }
  for (const pair of [...node.items]) {
    const key = isScalar(pair.key) ? pair.key.value : pair.key;
    if (key !== "id" && key !== "if") {
      node.delete(pair.key);
    }
  }
  for (const [key, value] of Object.entries(fields)) {
    node.set(key, document.createNode(value));
  }
  return print(document);
}
