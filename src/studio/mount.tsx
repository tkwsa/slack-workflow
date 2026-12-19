import { type ReactNode, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { StudioApi } from "./api-client.ts";
import { App } from "./app.tsx";

/** #root に Studio を出す */
export function mountStudio(api: StudioApi, banner?: ReactNode): void {
  const root = document.getElementById("root");
  if (root === null) {
    throw new Error("#root が無い");
  }
  createRoot(root).render(
    <StrictMode>
      <App api={api} banner={banner} />
    </StrictMode>,
  );
}
