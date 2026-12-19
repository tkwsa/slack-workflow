import type { Field } from "./format.ts";

export type NodeKind = "trigger" | "step" | "group" | "lane";

/** グラフの 1 ノード。path は yamlLines と同じ形（`steps.0` など） */
export type GraphNode = {
  id: string;
  kind: NodeKind;
  badge: string;
  title: string;
  fields: Field[];
  x: number;
  y: number;
  width: number;
  height: number;
  /** 入れ物（loop / onError）の中なら、その入れ物の id。座標は入れ物の左上から */
  parent?: string;
};

export type GraphEdge = { id: string; source: string; target: string };

export type Graph = { nodes: GraphNode[]; edges: GraphEdge[] };

export const NODE_WIDTH = 240;
export const NODE_HEIGHT = 76;
export const GAP = 36;
export const PAD = 16;
export const HEADER = 48;
export const LANE_GAP = 96;
