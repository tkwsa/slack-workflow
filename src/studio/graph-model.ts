import type { Workflow } from "../workflow/schema.ts";
import { describeTrigger, triggerFields } from "./describe-trigger.ts";
import { addNode, column, type LayoutContext } from "./graph-column.ts";
import {
  GAP,
  type Graph,
  type GraphNode,
  HEADER,
  LANE_GAP,
  NODE_HEIGHT,
  NODE_WIDTH,
  PAD,
} from "./graph-types.ts";
import type { Messages } from "./messages.ts";

export type { Graph, GraphEdge, GraphNode, InsertAt, NodeKind } from "./graph-types.ts";

/**
 * 定義をグラフにする。トリガーから steps を縦に並べ、onError は右の列に入れ物として置く。
 * editable なら列の最後に足すための枠を置き、onError が無ければその列に足す枠だけを置く
 */
export function buildGraph(t: Messages, workflow: Workflow, editable = false): Graph {
  const ctx: LayoutContext = { t, editable };
  const trigger: GraphNode = {
    id: "trigger",
    kind: "trigger",
    badge: "trigger",
    title: describeTrigger(t, workflow.trigger),
    fields: triggerFields(workflow.trigger),
    x: 0,
    y: 0,
    width: NODE_WIDTH,
    height: NODE_HEIGHT,
  };
  const main = column(ctx, workflow.steps, "steps", 0, NODE_HEIGHT + GAP);
  const edges = [...main.edges];
  if (workflow.steps.length > 0) {
    const insert = { seq: "steps", index: 0 };
    edges.push({ id: "trigger->steps.0", source: "trigger", target: "steps.0", insert });
  }
  const graph: Graph = { nodes: [trigger, ...main.nodes], edges };
  const x = Math.max(NODE_WIDTH, main.width) + LANE_GAP;
  const handlers = workflow.onError ?? [];
  if (handlers.length > 0) {
    const lane = column(ctx, handlers, "onError", PAD, HEADER, "onError");
    const size = { width: lane.width + PAD * 2, height: HEADER + lane.height + PAD };
    const node = { id: "onError", kind: "lane" as const, badge: "onError", title: t.onError };
    graph.nodes.push({ ...node, fields: [], x, y: 0, ...size }, ...lane.nodes);
    graph.edges.push(...lane.edges);
  } else if (editable) {
    graph.nodes.push({ ...addNode("onError", 0, x, 0), title: t.onError });
  }
  return graph;
}
