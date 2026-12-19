import type { Field } from "./format.ts";

/** add は編集できるときだけ出す、列の最後に足すための枠 */
export type NodeKind = "trigger" | "step" | "group" | "lane" | "add";

/** ステップを足す位置。seq は列の path（`steps`、`steps.2.steps`、`onError`） */
export type InsertAt = { seq: string; index: number };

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
  /** add の枠が足す位置 */
  insert?: InsertAt;
};

/** insert があれば、線の上の ＋ でその位置にステップを足せる */
export type GraphEdge = { id: string; source: string; target: string; insert?: InsertAt };

export type Graph = { nodes: GraphNode[]; edges: GraphEdge[] };

export const NODE_WIDTH = 240;
export const NODE_HEIGHT = 76;
export const GAP = 36;
export const ADD_HEIGHT = 32;
export const PAD = 16;
export const HEADER = 48;
export const LANE_GAP = 96;
