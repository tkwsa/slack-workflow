import { isWorkflowId, type ParseResult, parseWorkflow, type Workflow } from "./schema.ts";

export type WorkflowEntry = { id: string; source: string } & ParseResult;

type ChangeListener = () => void | Promise<void>;

/** 定義の置き場所。ディスク（store-fs.ts）とメモリ（デモ用）がある */
export interface WorkflowFiles {
  ids(): Promise<string[]>;
  /** 無ければ null */
  read(id: string): Promise<string | null>;
  /** 同じ id があれば書かずに false */
  create(id: string, source: string): Promise<boolean>;
  /** 無ければ書かずに false */
  update(id: string, source: string): Promise<boolean>;
}

/** メモリに定義を置く。ブラウザで動かすデモで使う */
export function memoryFiles(initial: Record<string, string>): WorkflowFiles {
  const sources = new Map(Object.entries(initial));
  return {
    async ids() {
      return [...sources.keys()];
    },
    async read(id) {
      return sources.get(id) ?? null;
    },
    async create(id, source) {
      if (sources.has(id)) {
        return false;
      }
      sources.set(id, source);
      return true;
    },
    async update(id, source) {
      if (!sources.has(id)) {
        return false;
      }
      sources.set(id, source);
      return true;
    },
  };
}

/** 置き場所にある定義を id → YAML でまとめて読む（デモに埋め込むときに使う） */
export async function readAllFiles(files: WorkflowFiles): Promise<Record<string, string>> {
  const entries = await Promise.all(
    (await files.ids()).map(async function (id) {
      return [id, await files.read(id)] as const;
    }),
  );
  return Object.fromEntries(
    entries.flatMap(function ([id, source]) {
      return source === null ? [] : [[id, source]];
    }),
  );
}

/** 定義を検証しながら読み書きする。置き場所は WorkflowFiles で差し替える */
export class WorkflowStore {
  readonly #files: WorkflowFiles;
  readonly #listeners: ChangeListener[] = [];

  constructor(files: WorkflowFiles) {
    this.#files = files;
  }

  async list(): Promise<WorkflowEntry[]> {
    const ids = (await this.#files.ids()).sort();
    const entries = await Promise.all(ids.map(this.get, this));
    return entries.filter(function (entry): entry is WorkflowEntry {
      return entry !== null;
    });
  }

  /** 定義が正しく読めたものだけを返す */
  async workflows(): Promise<Workflow[]> {
    return (await this.list()).flatMap(function (entry) {
      return entry.ok ? [entry.workflow] : [];
    });
  }

  /** 定義が正しく読めたものだけを返す（workflow ステップが呼ぶ先を引くのに使う） */
  async workflow(id: string): Promise<Workflow | null> {
    const entry = await this.get(id);
    return entry?.ok ? entry.workflow : null;
  }

  async get(id: string): Promise<WorkflowEntry | null> {
    if (!isWorkflowId(id)) {
      return null;
    }
    const source = await this.#files.read(id);
    if (source === null) {
      return null;
    }
    const parsed = parseWorkflow(source);
    if (!parsed.ok) {
      return { id, source, ok: false, errors: parsed.errors };
    }
    if (parsed.workflow.id !== id) {
      return {
        id,
        source,
        ok: false,
        errors: [`id「${parsed.workflow.id}」がファイル名「${id}.yaml」と一致しない`],
      };
    }
    return { id, source, ok: true, workflow: parsed.workflow };
  }

  /** 既存の定義を上書きする。id は変えられない */
  async update(id: string, source: string): Promise<ParseResult> {
    const parsed = parseWorkflow(source);
    if (!parsed.ok) {
      return parsed;
    }
    if (parsed.workflow.id !== id) {
      return { ok: false, errors: [`id は「${id}」から変えられない`] };
    }
    if (!(await this.#files.update(id, source))) {
      return { ok: false, errors: [`ワークフロー「${id}」が見つからない`] };
    }
    await this.#notify();
    return parsed;
  }

  /** 新しい定義を作る。同じ id があれば失敗する */
  async create(source: string): Promise<ParseResult> {
    const parsed = parseWorkflow(source);
    if (!parsed.ok) {
      return parsed;
    }
    const { id } = parsed.workflow;
    if (!(await this.#files.create(id, source))) {
      return { ok: false, errors: [`ワークフロー「${id}」はすでにある`] };
    }
    await this.#notify();
    return parsed;
  }

  onChange(listener: ChangeListener): void {
    this.#listeners.push(listener);
  }

  async #notify(): Promise<void> {
    for (const listener of this.#listeners) {
      await listener();
    }
  }
}
