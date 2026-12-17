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
