import { Background, Controls, type Edge, ReactFlow } from "@xyflow/react";
import { useMemo } from "react";
import { type FlowNode, NODE_TYPES } from "./flow-node.tsx";
import type { Graph } from "./graph-model.ts";
import type { NodeStatus } from "./run-status.ts";

type Props = {
  graph: Graph;
  statuses: Map<string, NodeStatus>;
  /** ノードを押したとき。path は yamlLines と同じ形 */
  onSelect: (path: string) => void;
  /** 変わったときに表示範囲を合わせ直す（別のワークフローを開いたときなど） */
  fitKey: string;
};

/** 定義のグラフ。並べ方は定義から決まるので、ノードは動かせない */
export function GraphView({ graph, statuses, onSelect, fitKey }: Props) {
  const nodes = useMemo(
    function toFlowNodes(): FlowNode[] {
      return graph.nodes.map(function (node) {
        return {
          id: node.id,
          type: node.kind,
          position: { x: node.x, y: node.y },
          width: node.width,
          height: node.height,
          parentId: node.parent,
          data: { node, status: statuses.get(node.id) },
          draggable: false,
          connectable: false,
        };
      });
    },
    [graph, statuses],
  );
  const edges = useMemo(
    function toFlowEdges(): Edge[] {
      return graph.edges.map(function (edge) {
        const status = statuses.get(edge.target);
        return { ...edge, className: status, animated: status === "succeeded" };
      });
    },
    [graph, statuses],
  );
  return (
    <div className="graph-view">
      <ReactFlow
        key={fitKey}
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        fitView
        fitViewOptions={{ maxZoom: 1 }}
        nodesConnectable={false}
        nodesDraggable={false}
        onNodeClick={function selectNode(_event, node) {
          onSelect(node.id);
        }}
      >
        <Background gap={20} size={1} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
