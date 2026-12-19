import { Background, Controls, type Edge, ReactFlow, useNodesState } from "@xyflow/react";
import { useEffect, useMemo } from "react";
import { dropIndex } from "./drag-order.ts";
import { type FlowNode, NODE_TYPES } from "./flow-node.tsx";
import type { Graph, InsertAt } from "./graph-model.ts";
import { EDGE_TYPES } from "./insert-edge.tsx";
import type { NodeStatus } from "./run-status.ts";

type Props = {
  graph: Graph;
  statuses: Map<string, NodeStatus>;
  selected: string | null;
  /** ノードを押したとき。path は yamlLines と同じ形 */
  onSelect: (path: string) => void;
  /** 編集できるときだけ渡す。無ければ ＋ もドラッグも出さない */
  edit?: { onInsert: (at: InsertAt) => void; onMove: (path: string, toIndex: number) => void };
  /** 変わったときに表示範囲を合わせ直す（別のワークフローを開いたときなど） */
  fitKey: string;
};

/** 定義のグラフ。並べ方は定義から決まり、編集できるときは同じ列の中でだけドラッグで並べ替えられる */
export function GraphView({ graph, statuses, selected, onSelect, edit, fitKey }: Props) {
  const model = useMemo(
    function toFlowNodes(): FlowNode[] {
      return graph.nodes.map(function (node) {
        const movable = edit !== undefined && (node.kind === "step" || node.kind === "group");
        return {
          id: node.id,
          type: node.kind,
          position: { x: node.x, y: node.y },
          width: node.width,
          height: node.height,
          parentId: node.parent,
          extent: node.parent === undefined ? undefined : "parent",
          data: { node, status: statuses.get(node.id), onInsert: edit?.onInsert },
          selected: node.id === selected,
          draggable: movable,
          connectable: false,
        };
      });
    },
    [graph, statuses, selected, edit],
  );
  // ドラッグの途中は位置を手元で動かし、定義が変わったら定義の並びに戻す
  const [nodes, setNodes, onNodesChange] = useNodesState(model);
  useEffect(
    function followModel() {
      setNodes(model);
    },
    [model, setNodes],
  );
  const edges = useMemo(
    function toFlowEdges(): Edge[] {
      return graph.edges.map(function (edge) {
        const status = statuses.get(edge.target);
        const data = { insert: edge.insert, onInsert: edit?.onInsert };
        return {
          ...edge,
          type: "insert",
          data,
          className: status,
          animated: status === "succeeded",
        };
      });
    },
    [graph, statuses, edit],
  );
  return (
    <div className="graph-view">
      <ReactFlow
        key={fitKey}
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        onNodesChange={onNodesChange}
        fitView
        fitViewOptions={{ maxZoom: 1 }}
        nodesConnectable={false}
        onNodeClick={function selectNode(_event, node) {
          if (node.type !== "add") {
            onSelect(node.id);
          }
        }}
        onNodeDragStop={function reorder(_event, node) {
          const placed = graph.nodes.find(function (item) {
            return item.id === node.id;
          });
          const toIndex =
            placed === undefined
              ? null
              : dropIndex(graph.nodes, node.id, node.position.y + placed.height / 2);
          if (toIndex === null) {
            setNodes(model);
          } else {
            edit?.onMove(node.id, toIndex);
          }
        }}
      >
        <Background gap={20} size={1} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
