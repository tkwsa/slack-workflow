import { isMap, isSeq, LineCounter, type Node, parseDocument } from "yaml";

/**
 * 定義の各部分が YAML の何行目から始まるか（1 始まり）。
 * キーはグラフのノードと同じ path（`trigger`、`steps.0`、`steps.2.steps.1`、`onError.0`）。
 * 構文エラーがあっても、読めたところまでの行を返す
 */
export function yamlLines(source: string): Map<string, number> {
  const counter = new LineCounter();
  const document = parseDocument(source, { lineCounter: counter });
  const lines = new Map<string, number>();

  function lineOf(node: Node | null | undefined): number | undefined {
    const offset = node?.range?.[0];
    return offset === undefined ? undefined : counter.linePos(offset).line;
  }

  function record(path: string, node: Node | null | undefined): void {
    const line = lineOf(node);
    if (line !== undefined) {
      lines.set(path, line);
    }
  }

  function steps(prefix: string, node: unknown): void {
    if (!isSeq(node)) {
      return;
    }
    node.items.forEach(function (item, index) {
      const path = `${prefix}.${index}`;
      record(path, item as Node);
      if (isMap(item)) {
        steps(`${path}.steps`, item.get("steps", true));
      }
    });
  }

  const root = document.contents;
  if (isMap(root)) {
    record("trigger", root.get("trigger", true) as Node | undefined);
    steps("steps", root.get("steps", true));
    steps("onError", root.get("onError", true));
  }
  return lines;
}
