// LP の /demo で動く Studio。API はブラウザの中の Hono に送り、外には何も出さない
import "@xyflow/react/dist/style.css";
import "../studio/styles/studio.css";
import { createApiClient } from "../studio/api-client.ts";
import { mountStudio } from "../studio/mount.tsx";
import { createDemoApp } from "./app.ts";

/** ビルド時に src/demo/workflows/*.yaml から埋め込む（id → YAML） */
declare const DEMO_WORKFLOWS: Record<string, string>;

const { app } = await createDemoApp(DEMO_WORKFLOWS);

const banner = (
  <div className="demo-banner">
    <strong>Demo</strong> &mdash; running entirely in your browser. Slack posts, HTTP calls and LLM
    replies are simulated, and edits are lost on reload.
    <a href="/">About tasuki</a>
  </div>
);

document.querySelector(".demo-loading")?.remove();
mountStudio(
  createApiClient(function send(request) {
    return app.fetch(request);
  }),
  banner,
);
