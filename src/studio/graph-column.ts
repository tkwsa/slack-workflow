import type { Step } from "../workflow/schema.ts";
import {
  ADD_HEIGHT,
  GAP,
  type GraphEdge,
  type GraphNode,
  HEADER,
  NODE_HEIGHT,
  NODE_WIDTH,
  PAD,
} from "./graph-types.ts";
import type { Messages } from "./messages.ts";
import { stepFields } from "./step-fields.ts";

/** 並べるときの前提。editable なら列の最後に足すための枠を置く */
export type LayoutContext = { t: Messages; editable: boolean };

export type Placed = { nodes: GraphNode[]; edges: GraphEdge[]; width: number; height: number };

function stepNode(ctx: LayoutContext, step: Step, path: string, x: number, y: number): Placed {
  const base = {
    id: path,
    badge: step.type,
    title: step.id,
    fields: stepFields(ctx.t, step),
    x,
    y,
  };
  if (step.type !== "loop") {
    const node = { ...base, kind: "step" as const, width: NODE_WIDTH, height: NODE_HEIGHT };
    return { nodes: [node], edges: [], width: NODE_WIDTH, height: NODE_HEIGHT };
  }
  const inner = column(ctx, step.steps, `${path}.steps`, PAD, HEADER, path);
  const width = Math.max(NODE_WIDTH, inner.width) + PAD * 2;
  const height = HEADER + inner.height + PAD;
  const group = { ...base, kind: "group" as const, width, height };
  return { nodes: [group, ...inner.nodes], edges: inner.edges, width, height };
}

/** 列の最後に足すための枠 */
export function addNode(
  seq: string,
  index: number,
  x: number,
  y: number,
  parent?: string,
): GraphNode {
  return {
    id: `${seq}.+`,
    kind: "add",
    badge: "+",
    title: "",
    fields: [],
    x,
    y,
    width: NODE_WIDTH,
    height: ADD_HEIGHT,
    parent,
    insert: { seq, index },
  };
}

/** ステップを上から下へ並べ、前後を線でつなぐ（線の ＋ で間に足せる）。parent があれば中のノードに付ける */
export function column(
  ctx: LayoutContext,
  steps: Step[],
  prefix: string,
  x: number,
  y: number,
  parent?: string,
): Placed {
  const placed: Placed = { nodes: [], edges: [], width: 0, height: 0 };
  let top = y;
  steps.forEach(function (step, index) {
    const path = `${prefix}.${index}`;
    const part = stepNode(ctx, step, path, x, top);
    const [head] = part.nodes;
    if (head !== undefined && parent !== undefined) {
      head.parent = parent;
    }
    placed.nodes.push(...part.nodes);
    placed.edges.push(...part.edges);
    if (index > 0) {
      const source = `${prefix}.${index - 1}`;
      const insert = { seq: prefix, index };
      placed.edges.push({ id: `${source}->${path}`, source, target: path, insert });
    }
    top += part.height + GAP;
    placed.width = Math.max(placed.width, part.width);
  });
  if (ctx.editable) {
    placed.nodes.push(addNode(prefix, steps.length, x, top, parent));
    top += ADD_HEIGHT + GAP;
    placed.width = Math.max(placed.width, NODE_WIDTH);
  }
  placed.height = Math.max(0, top - y - GAP);
  return placed;
}
