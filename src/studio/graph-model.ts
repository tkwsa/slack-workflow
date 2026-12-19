import type { Step, Workflow } from "../workflow/schema.ts";
import { describeTrigger, triggerFields } from "./describe-trigger.ts";
import {
  GAP,
  type Graph,
  type GraphEdge,
  type GraphNode,
  HEADER,
  LANE_GAP,
  NODE_HEIGHT,
  NODE_WIDTH,
  PAD,
} from "./graph-types.ts";
import type { Messages } from "./messages.ts";
import { stepFields } from "./step-fields.ts";

export type { Graph, GraphEdge, GraphNode, NodeKind } from "./graph-types.ts";

type Placed = { nodes: GraphNode[]; edges: GraphEdge[]; width: number; height: number };

function stepNode(t: Messages, step: Step, path: string, x: number, y: number): Placed {
  const base = { id: path, badge: step.type, title: step.id, fields: stepFields(t, step), x, y };
  if (step.type !== "loop") {
    const node = { ...base, kind: "step" as const, width: NODE_WIDTH, height: NODE_HEIGHT };
    return { nodes: [node], edges: [], width: NODE_WIDTH, height: NODE_HEIGHT };
  }
  const inner = column(t, step.steps, `${path}.steps`, PAD, HEADER, path);
  const width = Math.max(NODE_WIDTH, inner.width) + PAD * 2;
  const height = HEADER + inner.height + PAD;
  const group = { ...base, kind: "group" as const, width, height };
  return { nodes: [group, ...inner.nodes], edges: inner.edges, width, height };
}

/** ステップを上から下へ並べ、前後を線でつなぐ。parent があれば中のノードに付ける */
function column(
  t: Messages,
  steps: Step[],
  prefix: string,
  x: number,
  y: number,
  parent?: string,
): Placed {
  const placed: Placed = { nodes: [], edges: [], width: 0, height: 0 };
  let top = y;
  let previous: string | undefined;
  steps.forEach(function (step, index) {
    const path = `${prefix}.${index}`;
    const part = stepNode(t, step, path, x, top);
    const [head] = part.nodes;
    if (head !== undefined && parent !== undefined) {
      head.parent = parent;
    }
    placed.nodes.push(...part.nodes);
    placed.edges.push(...part.edges);
    if (previous !== undefined) {
      placed.edges.push({ id: `${previous}->${path}`, source: previous, target: path });
    }
    previous = path;
    top += part.height + GAP;
    placed.width = Math.max(placed.width, part.width);
  });
  placed.height = Math.max(0, top - y - GAP);
  return placed;
}

/** 定義をグラフにする。トリガーから steps を縦に並べ、onError は右の列に入れ物として置く */
export function buildGraph(t: Messages, workflow: Workflow): Graph {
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
  const main = column(t, workflow.steps, "steps", 0, NODE_HEIGHT + GAP);
  const edges = [...main.edges];
  if (workflow.steps.length > 0) {
    edges.push({ id: "trigger->steps.0", source: "trigger", target: "steps.0" });
  }
  const graph: Graph = { nodes: [trigger, ...main.nodes], edges };
  if (workflow.onError !== undefined && workflow.onError.length > 0) {
    const lane = column(t, workflow.onError, "onError", PAD, HEADER, "onError");
    const x = Math.max(NODE_WIDTH, main.width) + LANE_GAP;
    const size = { width: lane.width + PAD * 2, height: HEADER + lane.height + PAD };
    const node = { id: "onError", kind: "lane" as const, badge: "onError", title: t.onError };
    graph.nodes.push({ ...node, fields: [], x, y: 0, ...size }, ...lane.nodes);
    graph.edges.push(...lane.edges);
  }
  return graph;
}
