import { Background, Controls, ReactFlow, useNodesState } from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { dropIndex } from "./drag-order.ts";
import { toFlowEdges, toFlowNodes } from "./flow-elements.ts";
import { NODE_TYPES } from "./flow-node.tsx";
import type { Graph, InsertAt } from "./graph-model.ts";
import { EDGE_TYPES } from "./insert-edge.tsx";
import type { NodeStatus } from "./run-status.ts";

type Props = {
  graph: Graph;
  statuses: Map<string, NodeStatus>;
  selected: string | null;
  /** ノードを押したとき。path は yamlLines と同じ形 */
  onSelect: (path: string) => void;
  /** 編集できるときだけ ＋ とドラッグを出す */
  editable: boolean;
  onInsert: (at: InsertAt) => void;
  /** toIndex は同じ列の中の、移したあとの位置 */
  onMove: (path: string, toIndex: number) => void;
  /** 変わったときに表示範囲を合わせ直す（別のワークフローを開いたときなど） */
  fitKey: string;
};

/** 定義のグラフ。並べ方は定義から決まり、編集できるときは同じ列の中でだけドラッグで並べ替えられる */
export function GraphView(props: Props) {
  const { graph, statuses, selected, onSelect, editable, fitKey } = props;
  // ＋ の押し先は描くたびに変わるので、ノードを作り直さないよう最新のものを参照で引く
  const latest = useRef(props);
  latest.current = props;
  const insertAt = useCallback(function insertAt(at: InsertAt) {
    latest.current.onInsert(at);
  }, []);
  const onInsert = editable ? insertAt : undefined;
  const model = useMemo(
    function buildNodes() {
      return toFlowNodes(graph, { statuses, selected, onInsert });
    },
    [graph, statuses, selected, onInsert],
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
    function buildEdges() {
      return toFlowEdges(graph, { statuses, onInsert });
    },
    [graph, statuses, onInsert],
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
          const toIndex = dropIndex(graph.nodes, node.id, node.position.y + (node.height ?? 0) / 2);
          if (toIndex === null) {
            setNodes(model);
          } else {
            latest.current.onMove(node.id, toIndex);
          }
        }}
      >
        <Background gap={20} size={1} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
