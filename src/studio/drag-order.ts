import { splitPath } from "./edit/yaml-document.ts";
import type { GraphNode } from "./graph-model.ts";

/**
 * ドラッグで落とした高さから、同じ列の中の移し先（移したあとの位置）を決める。
 * 落とした所より上にある同じ列のステップの数がそのまま位置になる。位置が変わらなければ null
 */
export function dropIndex(nodes: GraphNode[], path: string, centerY: number): number | null {
  const { seq, index } = splitPath(path);
  const toIndex = nodes.filter(function (node) {
    return (
      (node.kind === "step" || node.kind === "group") &&
      node.id !== path &&
      splitPath(node.id).seq === seq &&
      node.y + node.height / 2 < centerY
    );
  }).length;
  return toIndex === index ? null : toIndex;
}
