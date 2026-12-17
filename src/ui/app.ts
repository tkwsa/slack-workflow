import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { createUiRoutes } from "./routes.ts";
import type { UiRoutesDeps } from "./routes-deps.ts";

export type UiDeps = UiRoutesDeps & {
  /** 受け付ける Host（`127.0.0.1:3000` など） */
  allowedHosts: string[];
};

/** URL は既定のポート（80 / 443）を省くので、比較のために補う */
function hostWithPort(url: URL): string {
  return url.port === "" ? `${url.hostname}:${url.protocol === "https:" ? 443 : 80}` : url.host;
}

/**
 * サーバーで配る画面。認証なしのローカル画面なので、他サイトから定義を書き換えられないようにする。
 * DNS リバインディング（攻撃者のドメインを 127.0.0.1 に向ける）では Origin も同一になり
 * CSRF の判定をすり抜けるので、先に Host を許可リストで確かめる
 */
export function createUiApp(deps: UiDeps): Hono {
  const allowedHosts = new Set(deps.allowedHosts);
  const app = new Hono();
  app.use(async function (c, next) {
    if (!allowedHosts.has(hostWithPort(new URL(c.req.url)))) {
      return c.text("Forbidden host", 403);
    }
    await next();
  });
  app.use(csrf());
  app.route("/", createUiRoutes(deps));
  return app;
}
