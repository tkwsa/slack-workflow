// サーバーが配る Studio の入口。API は同じオリジンの /api
import "@xyflow/react/dist/style.css";
import "./styles/studio.css";
import { createApiClient } from "./api-client.ts";
import { mountStudio } from "./mount.tsx";

mountStudio(
  createApiClient(function send(request) {
    return fetch(request);
  }),
);
