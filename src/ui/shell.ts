import type { Locale } from "./routes-deps.ts";
import { THEME_CSS } from "./theme.ts";

/** 画面を読み込むまでの地。JS が動かない環境のために一言だけ出す */
export function studioShell(lang: Locale, assets: string): string {
  return `<!doctype html>
<html lang="${lang}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>tasuki</title>
    <style>${THEME_CSS}</style>
    <link rel="stylesheet" href="${assets}/studio.css" />
    <script type="module" src="${assets}/studio.js"></script>
  </head>
  <body>
    <div id="root"><noscript>tasuki Studio needs JavaScript.</noscript></div>
  </body>
</html>
`;
}
