import type { LlmClient } from "../workflow/engine.ts";

const DEFAULT_LLM_MAX_CONCURRENCY = 4;

/**
 * 同時に走る呼び出しを max 件までにする。超えた分は来た順に待たせる。
 * 実行をまたいで効くよう、プロセスで 1 つだけ作って全ワークフローで共有する。
 */
export function limitConcurrency(
  client: LlmClient,
  max: number = DEFAULT_LLM_MAX_CONCURRENCY,
): LlmClient {
  // 0 以下だと誰も枠を取れず、全部の呼び出しが永久に待つ
  if (!Number.isInteger(max) || max < 1) {
    throw new Error(`同時実行数は 1 以上の整数にする（${max}）`);
  }
  let running = 0;
  const waiting: (() => void)[] = [];
  async function acquire(): Promise<void> {
    if (running < max) {
      running += 1;
      return;
    }
    await new Promise<void>(function (resolve) {
      return waiting.push(resolve);
    });
  }
  // 待っている呼び出しがあれば、枠を返さずにそのまま渡す
  function release(): void {
    const next = waiting.shift();
    if (next === undefined) {
      running -= 1;
    } else {
      next();
    }
  }
  return {
    async complete(request) {
      await acquire();
      try {
        return await client.complete(request);
      } finally {
        release();
      }
    },
  };
}
