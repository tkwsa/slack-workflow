import type { RunResult } from "./engine.ts";

/** 直近の実行結果をメモリに持つ。プロセスを止めると消える */
export class RunHistory {
  readonly #limit: number;
  #runs: RunResult[] = [];

  constructor(limit = 50) {
    this.#limit = limit;
  }

  add(run: RunResult): void {
    this.#runs = [run, ...this.#runs].slice(0, this.#limit);
  }

  /** 新しい順 */
  list(workflowId?: string): RunResult[] {
    return workflowId === undefined
      ? this.#runs
      : this.#runs.filter(function (run) {
          return run.workflowId === workflowId;
        });
  }

  get(runId: string): RunResult | undefined {
    return this.#runs.find(function (run) {
      return run.id === runId;
    });
  }
}
