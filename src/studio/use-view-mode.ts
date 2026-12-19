import { useEffect, useState } from "react";
import { usePanelRef } from "react-resizable-panels";

/** 中央の見せ方。visual はグラフとフォーム、yaml はエディタだけ、split は全部 */
export type ViewMode = "visual" | "split" | "yaml";

export const VIEW_MODES: ViewMode[] = ["visual", "split", "yaml"];

/**
 * 見せ方に合わせてペインを畳む。エディタは畳むだけで外さない
 * （外すと undo の履歴が消え、グラフからの操作を戻せなくなる）
 */
export function useViewMode() {
  const [mode, setMode] = useState<ViewMode>("split");
  const editor = usePanelRef();
  const graph = usePanelRef();
  const inspector = usePanelRef();
  useEffect(
    function applyMode() {
      const shown = {
        editor: mode !== "visual",
        graph: mode !== "yaml",
        inspector: mode !== "yaml",
      };
      for (const [key, panel] of [
        ["editor", editor],
        ["graph", graph],
        ["inspector", inspector],
      ] as const) {
        if (shown[key]) {
          panel.current?.expand();
        } else {
          panel.current?.collapse();
        }
      }
    },
    [mode, editor, graph, inspector],
  );
  return { mode, setMode, panels: { editor, graph, inspector } };
}
