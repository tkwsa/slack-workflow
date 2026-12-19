import { Handle, type Node, type NodeProps, Position } from "@xyflow/react";
import type { GraphNode } from "./graph-model.ts";
import type { NodeStatus } from "./run-status.ts";

export type FlowNodeData = { node: GraphNode; status?: NodeStatus };
export type FlowNode = Node<FlowNodeData>;

function className(base: string, data: FlowNodeData): string {
  return [base, data.node.kind, data.status].filter(Boolean).join(" ");
}

/** トリガーとステップ。上下に線の口を持つ */
export function StepNode({ data }: NodeProps<FlowNode>) {
  const { node } = data;
  return (
    <div className={className("flow-node", data)}>
      <Handle type="target" position={Position.Top} isConnectable={false} />
      <div className="flow-node-head">
        <span className="badge">{node.badge}</span>
        <strong title={node.title}>{node.title}</strong>
        {data.status === undefined ? null : (
          <span className="status-dot" data-status={data.status} title={data.status} />
        )}
      </div>
      <dl>
        {node.fields
          .filter(function withoutCondition([key]) {
            return key !== "if";
          })
          .slice(0, 2)
          .map(function renderField([key, value]) {
            return (
              <div key={key}>
                <dt>{key}</dt>
                <dd title={value}>{value}</dd>
              </div>
            );
          })}
      </dl>
      <Handle type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  );
}

/** 中にステップを持つ入れ物（loop と onError） */
export function GroupNode({ data }: NodeProps<FlowNode>) {
  const { node } = data;
  return (
    <div className={className("flow-group", data)}>
      <Handle type="target" position={Position.Top} isConnectable={false} />
      <div className="flow-node-head">
        <span className="badge">{node.badge}</span>
        <strong title={node.title}>{node.title}</strong>
        {node.fields[0] === undefined ? null : <code>{node.fields.at(-1)?.[1]}</code>}
      </div>
      <Handle type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  );
}

export const NODE_TYPES = { trigger: StepNode, step: StepNode, group: GroupNode, lane: GroupNode };
