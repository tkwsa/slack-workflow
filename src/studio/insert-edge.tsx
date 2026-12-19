import {
  BaseEdge,
  type Edge,
  EdgeLabelRenderer,
  type EdgeProps,
  getSmoothStepPath,
} from "@xyflow/react";
import type { InsertAt } from "./graph-model.ts";

export type InsertEdgeData = { insert?: InsertAt; onInsert?: (at: InsertAt) => void };
export type InsertEdgeType = Edge<InsertEdgeData, "insert">;

/** ステップの間の線。真ん中の ＋ で、その位置にステップを足す */
export function InsertEdge(props: EdgeProps<InsertEdgeType>) {
  const [path, labelX, labelY] = getSmoothStepPath(props);
  const insert = props.data?.insert;
  const onInsert = props.data?.onInsert;
  return (
    <>
      <BaseEdge id={props.id} path={path} />
      {insert === undefined || onInsert === undefined ? null : (
        <EdgeLabelRenderer>
          <button
            type="button"
            className="edge-insert nodrag nopan"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
            aria-label="+"
            onClick={function insertHere() {
              onInsert(insert);
            }}
          >
            +
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export const EDGE_TYPES = { insert: InsertEdge };
