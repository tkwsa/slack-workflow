import type { Edge } from "@xyflow/react";
import type { FlowNode } from "./flow-node.tsx";
import type { Graph, InsertAt } from "./graph-model.ts";
import type { NodeStatus } from "./run-status.ts";

type View = {
  statuses: Map<string, NodeStatus>;
  selected: string | null;
  /** 編集できるときだけ渡す。ドラッグと ＋ はこれがあるときだけ出す */
  onInsert: ((at: InsertAt) => void) | undefined;
};

/** グラフのノードを React Flow のノードにする */
export function toFlowNodes(graph: Graph, { statuses, selected, onInsert }: View): FlowNode[] {
  return graph.nodes.map(function (node) {
    const movable = onInsert !== undefined && (node.kind === "step" || node.kind === "group");
    return {
      id: node.id,
      type: node.kind,
      position: { x: node.x, y: node.y },
      width: node.width,
      height: node.height,
      parentId: node.parent,
      extent: node.parent === undefined ? undefined : "parent",
      data: { node, status: statuses.get(node.id), onInsert },
      selected: node.id === selected,
      draggable: movable,
      connectable: false,
    };
  });
}

/** グラフの線を React Flow の線にする。実行の状態で色を変え、＋ で間に足せるようにする */
export function toFlowEdges(graph: Graph, { statuses, onInsert }: Omit<View, "selected">): Edge[] {
  return graph.edges.map(function (edge) {
    const status = statuses.get(edge.target);
    const data = { insert: edge.insert, onInsert };
    return { ...edge, type: "insert", data, className: status, animated: status === "succeeded" };
  });
}
