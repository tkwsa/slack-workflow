import { html } from "hono/html";
import type { Html, Messages } from "./messages.ts";
import { STYLE } from "./style.ts";

/** どの画面にも共通の枠。見出しの横に Slack の接続状態を出す */
export function layout(t: Messages, title: string, body: Html, slackConnected: boolean): Html {
  return html`<!doctype html>
  <html lang="${t.lang}">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>${title} - tasuki</title>
      <style>
        ${STYLE}
      </style>
    </head>
    <body>
      <header>
        <h1><a href="/">tasuki</a></h1>
        <span class="muted">${t.slackStatus(slackConnected)}</span>
      </header>
      ${body}
    </body>
  </html>`;
}
