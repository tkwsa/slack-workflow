import type { GraphNode } from "./graph-model.ts";

const STEP_PATH = /^(.+)\.(\d+)$/;

/**
 * ドラッグで落とした高さから、同じ列の中の移し先を決める。移し先は moveStep の toIndex
 * （移す前の列での位置）で返し、位置が変わらなければ null
 */
export function dropIndex(nodes: GraphNode[], path: string, centerY: number): number | null {
  const match = STEP_PATH.exec(path);
  if (match?.[1] === undefined || match[2] === undefined) {
    return null;
  }
  const seq = match[1];
  const index = Number(match[2]);
  const above = nodes.filter(function (node) {
    const sibling = STEP_PATH.exec(node.id);
    return sibling?.[1] === seq && node.id !== path && node.y + node.height / 2 < centerY;
  }).length;
  const toIndex = above >= index ? above + 1 : above;
  return toIndex === index || toIndex === index + 1 ? null : toIndex;
}
