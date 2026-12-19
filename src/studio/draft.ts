import { useReducer } from "react";
import { type ParseResult, parseWorkflow, type Workflow } from "../workflow/schema.ts";

/** 編集中の定義。グラフは最後に正しく読めた定義から描く（書きかけで消えないように） */
export type Draft = {
  source: string;
  /** 最後に保存した（読み込んだ）ときの定義。source と違えば未保存の変更がある */
  saved: string;
  parsed: ParseResult;
  lastValid: Workflow | null;
};

type Action = { type: "edit" | "saved"; source: string };

export function initDraft(original: string): Draft {
  // エディタは改行を LF にそろえるので、CRLF のファイルを開いただけで未保存に見えないよう先にそろえる
  const source = original.replaceAll("\r\n", "\n");
  const parsed = parseWorkflow(source);
  return { source, saved: source, parsed, lastValid: parsed.ok ? parsed.workflow : null };
}

export function draftReducer(draft: Draft, action: Action): Draft {
  switch (action.type) {
    case "saved":
      return { ...draft, saved: action.source };
    case "edit": {
      const parsed = parseWorkflow(action.source);
      const lastValid = parsed.ok ? parsed.workflow : draft.lastValid;
      return { ...draft, source: action.source, parsed, lastValid };
    }
  }
}

export function useDraft(source: string) {
  return useReducer(draftReducer, source, initDraft);
}
