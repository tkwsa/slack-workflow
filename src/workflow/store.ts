import { access, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isWorkflowId, type ParseResult, parseWorkflow, type Workflow } from "./schema.ts";

const EXTENSION = ".yaml";

export type WorkflowEntry = { id: string; source: string } & ParseResult;

type ChangeListener = () => void | Promise<void>;

const hasCode = (error: Error, code: string): boolean =>
  (error as NodeJS.ErrnoException).code === code;

/**
 * `{dir}/{id}.yaml` をワークフロー定義として読み書きする。
 * 毎回ディスクから読むので、エディタで直接書き換えても画面には反映される。
 */
export class WorkflowStore {
  readonly #dir: string;
  readonly #listeners: ChangeListener[] = [];

  constructor(dir: string) {
    this.#dir = dir;
  }

  async list(): Promise<WorkflowEntry[]> {
    const files = (await readdir(this.#dir)).filter((file) => file.endsWith(EXTENSION)).sort();
    const entries = await Promise.all(
      files.map((file) => this.get(file.slice(0, -EXTENSION.length))),
    );
    return entries.filter((entry): entry is WorkflowEntry => entry !== null);
  }

  /** 定義が正しく読めたものだけを返す */
  async workflows(): Promise<Workflow[]> {
    return (await this.list()).flatMap((entry) => (entry.ok ? [entry.workflow] : []));
  }

  async get(id: string): Promise<WorkflowEntry | null> {
    if (!isWorkflowId(id)) return null;
    let source: string;
    try {
      source = await readFile(this.#path(id), "utf8");
    } catch (error) {
      if (hasCode(error as Error, "ENOENT")) return null;
      throw error;
    }
    const parsed = parseWorkflow(source);
    if (!parsed.ok) return { id, source, ok: false, errors: parsed.errors };
    if (parsed.workflow.id !== id) {
      return {
        id,
        source,
        ok: false,
        errors: [`id「${parsed.workflow.id}」がファイル名「${id}${EXTENSION}」と一致しない`],
      };
    }
    return { id, source, ok: true, workflow: parsed.workflow };
  }

  /** 既存の定義を上書きする。id は変えられない */
  async update(id: string, source: string): Promise<ParseResult> {
    const parsed = parseWorkflow(source);
    if (!parsed.ok) return parsed;
    if (parsed.workflow.id !== id) {
      return { ok: false, errors: [`id は「${id}」から変えられない`] };
    }
    try {
      await access(this.#path(id));
    } catch {
      return { ok: false, errors: [`ワークフロー「${id}」が見つからない`] };
    }
    await writeFile(this.#path(id), source, "utf8");
    await this.#notify();
    return parsed;
  }

  /** 新しい定義を作る。同じ id があれば失敗する */
  async create(source: string): Promise<ParseResult> {
    const parsed = parseWorkflow(source);
    if (!parsed.ok) return parsed;
    const { id } = parsed.workflow;
    try {
      await writeFile(this.#path(id), source, { encoding: "utf8", flag: "wx" });
    } catch (error) {
      if (hasCode(error as Error, "EEXIST")) {
        return { ok: false, errors: [`ワークフロー「${id}」はすでにある`] };
      }
      throw error;
    }
    await this.#notify();
    return parsed;
  }

  onChange(listener: ChangeListener): void {
    this.#listeners.push(listener);
  }

  #path(id: string): string {
    return join(this.#dir, `${id}${EXTENSION}`);
  }

  async #notify(): Promise<void> {
    for (const listener of this.#listeners) await listener();
  }
}
