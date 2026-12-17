import { access, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { WorkflowFiles } from "./store-files.ts";

const EXTENSION = ".yaml";

function hasCode(error: unknown, code: string): boolean {
  return (error as NodeJS.ErrnoException).code === code;
}

/**
 * `{dir}/{id}.yaml` に定義を置く。
 * 毎回ディスクから読むので、エディタで直接書き換えても画面には反映される。
 */
export function directoryFiles(dir: string): WorkflowFiles {
  function path(id: string): string {
    return join(dir, `${id}${EXTENSION}`);
  }
  return {
    async ids() {
      return (await readdir(dir))
        .filter(function (file) {
          return file.endsWith(EXTENSION);
        })
        .map(function (file) {
          return file.slice(0, -EXTENSION.length);
        });
    },
    async read(id) {
      try {
        return await readFile(path(id), "utf8");
      } catch (error) {
        if (hasCode(error, "ENOENT")) {
          return null;
        }
        throw error;
      }
    },
    async create(id, source) {
      try {
        await writeFile(path(id), source, { encoding: "utf8", flag: "wx" });
        return true;
      } catch (error) {
        if (hasCode(error, "EEXIST")) {
          return false;
        }
        throw error;
      }
    },
    async update(id, source) {
      try {
        await access(path(id));
      } catch {
        return false;
      }
      await writeFile(path(id), source, "utf8");
      return true;
    },
  };
}
