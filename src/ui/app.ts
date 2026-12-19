import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { createStudioApi } from "./api.ts";
import type { UiRoutesDeps } from "./routes-deps.ts";
import { studioShell } from "./shell.ts";

export type UiDeps = UiRoutesDeps & {
  /** 受け付ける Host（`127.0.0.1:3000` など） */
  allowedHosts: string[];
  /** `pnpm build:studio` が書き出した画面の置き場所。省略時は studio-dist */
  assetsDir?: string;
};

const ASSETS = "/studio";

/** URL は既定のポート（80 / 443）を省くので、比較のために補う */
function hostWithPort(url: URL): string {
  return url.port === "" ? `${url.hostname}:${url.protocol === "https:" ? 443 : 80}` : url.host;
}

/**
 * サーバーで配る画面と API。認証なしのローカル画面なので、他サイトから定義を書き換えられないようにする。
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
  // API は JSON しか読まないが、フォーム送信は念のためここでも断る
  app.use(csrf());
  app.route("/api", createStudioApi(deps));
  app.use(
    `${ASSETS}/*`,
    serveStatic({
      root: deps.assetsDir ?? "studio-dist",
      rewriteRequestPath(path) {
        return path.slice(ASSETS.length);
      },
    }),
  );
  app.get("/", function (c) {
    return c.html(studioShell(deps.locale ?? "ja", ASSETS));
  });
  // 以前の画面の URL（/workflows/hello など）は、Studio の同じ場所へ送る
  app.get("/:kind{workflows|runs}/:id", function (c) {
    return c.redirect(`/#/${c.req.param("kind")}/${encodeURIComponent(c.req.param("id"))}`, 301);
  });
  app.get("/new", function (c) {
    return c.redirect("/#/new", 301);
  });
  return app;
}
