import { createDemoApp } from "./app.ts";

/** ビルド時に workflows/*.yaml から埋め込む（id → YAML） */
declare const DEMO_WORKFLOWS: Record<string, string>;

const BASE = "/demo";
const MAX_REDIRECTS = 5;

const { app } = await createDemoApp(DEMO_WORKFLOWS);

/** ブラウザの URL（/demo/...）を画面の中のパスにする */
const toAppUrl = (url: URL): URL =>
  new URL(`${url.pathname.slice(BASE.length) || "/"}${url.search}`, location.origin);

const toBrowserPath = (url: URL): string => `${BASE}${url.pathname}${url.search}`;

const BANNER = `<div class="demo-banner">
  <strong>Demo</strong> &mdash; running entirely in your browser. Slack posts, HTTP calls and LLM
  replies are simulated, and edits are lost on reload.
  <a href="/">About tasuki</a>
</div>`;

const render = (source: string): void => {
  const page = new DOMParser().parseFromString(source, "text/html");
  document.title = page.title;
  document.head.replaceChildren(...[...page.head.children].map((node) => document.adoptNode(node)));
  const style = document.createElement("link");
  style.rel = "stylesheet";
  style.href = `${BASE}/demo.css`;
  document.head.append(style);
  document.body.replaceWith(document.adoptNode(page.body));
  // 画面の中のリンクは / 始まりなので、新しいタブで開いても届くよう /demo を付ける
  for (const [selector, attribute] of [
    ["a[href^='/']", "href"],
    ["form[action^='/']", "action"],
    ["button[formaction^='/']", "formaction"],
  ] as const) {
    for (const element of document.querySelectorAll(selector)) {
      element.setAttribute(attribute, `${BASE}${element.getAttribute(attribute)}`);
    }
  }
  document.body.insertAdjacentHTML("afterbegin", BANNER);
  window.scrollTo(0, 0);
};

/**
 * 画面に依頼してその結果を描き、push なら URL を履歴に足す。リダイレクトは辿り、辿った先を履歴に足す。
 * リダイレクトしない POST（テスト実行など）は、再読み込みで送り直さないよう URL を変えない。
 */
const show = async (request: Request, push: boolean): Promise<void> => {
  try {
    let url = new URL(request.url);
    let response = await app.fetch(request);
    for (
      let hop = 0;
      hop < MAX_REDIRECTS && response.status >= 300 && response.status < 400;
      hop++
    ) {
      url = new URL(response.headers.get("location") ?? "/", url);
      response = await app.fetch(new Request(url));
      push = true;
    }
    render(await response.text());
    if (push) window.history.pushState(null, "", toBrowserPath(url));
  } catch (error) {
    render(`<!doctype html><title>Error</title><p>${String(error).replaceAll("<", "&lt;")}</p>`);
  }
};

const current = (): Request => new Request(toAppUrl(new URL(location.href)));

document.addEventListener("click", (event) => {
  const link = (event.target as Element | null)?.closest("a");
  if (link === null || link === undefined) return;
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return;
  }
  const url = new URL(link.href);
  if (url.origin !== location.origin || !url.pathname.startsWith(`${BASE}/`)) return;
  event.preventDefault();
  void show(new Request(toAppUrl(url)), true);
});

document.addEventListener("submit", (event) => {
  const form = event.target as HTMLFormElement;
  const submitter = event.submitter as HTMLButtonElement | null;
  const action = submitter?.getAttribute("formaction") ?? form.getAttribute("action") ?? "";
  const url = new URL(action, location.href);
  if (!url.pathname.startsWith(`${BASE}/`)) return;
  event.preventDefault();
  // 画面のフォームにファイルの入力は無いので、値はすべて文字列
  const fields = new FormData(form, submitter) as unknown as Record<string, string>;
  void show(
    new Request(toAppUrl(url), { method: "POST", body: new URLSearchParams(fields) }),
    false,
  );
});

window.addEventListener("popstate", () => void show(current(), false));

void show(current(), false);
