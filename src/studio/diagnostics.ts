/** エディタに出す 1 件。line は 1 始まり */
export type Diagnostic = { line: number; message: string };

const YAML_POSITION = /at line (\d+), column \d+/;

/** 検証エラーの path（`steps.0.text`）から、行の分かっている一番近い親（`steps.0`）を探す */
function lineOfPath(lines: Map<string, number>, path: string): number | undefined {
  const parts = path.split(".");
  for (let length = parts.length; length > 0; length--) {
    const line = lines.get(parts.slice(0, length).join("."));
    if (line !== undefined) {
      return line;
    }
  }
  return undefined;
}

/**
 * 定義のエラー文を、エディタの行に付ける（lines は yamlLines の結果）。構文エラーは文中の行番号、検証エラーは先頭の path から決める。
 * 行の分からないエラーは 1 行目に付ける（一覧には全部出すので、ここでは落とさない）
 */
export function toDiagnostics(lines: Map<string, number>, errors: string[]): Diagnostic[] {
  return errors.map(function (message) {
    const position = YAML_POSITION.exec(message);
    if (position?.[1] !== undefined) {
      return { line: Number(position[1]), message };
    }
    const path = /^([\w.]+): /.exec(message)?.[1];
    return { line: (path === undefined ? undefined : lineOfPath(lines, path)) ?? 1, message };
  });
}
