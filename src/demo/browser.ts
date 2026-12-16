import { createDemoApp } from "./app.ts";

/** ビルド時に src/demo/workflows/*.yaml から埋め込む（id → YAML） */
declare const DEMO_WORKFLOWS: Record<string, string>;

// 画面の中のパスは URL のハッシュに置く（/demo/#/workflows/hello）。
// 配信側に「/demo 以下はすべて入口を返す」設定が要らず、深いリンクや再読み込みもそのまま効く
const ENTRY = "/demo/";
const BASE = `${ENTRY}#`;
const MAX_REDIRECTS = 5;

const { app } = await createDemoApp(DEMO_WORKFLOWS);

/** デモの中を指す URL（/demo/#/...）なら、画面の中のパスにする */
function toAppUrl(url: URL): URL | null {
  if (url.origin !== location.origin || url.pathname !== ENTRY) {
    return null;
  }
  return new URL(url.hash.startsWith("#/") ? url.hash.slice(1) : "/", location.origin);
}

function toBrowserPath(url: URL): string {
  return `${BASE}${url.pathname}${url.search}`;
}

const BANNER = `<div class="demo-banner">
  <strong>Demo</strong> &mdash; running entirely in your browser. Slack posts, HTTP calls and LLM
  replies are simulated, and edits are lost on reload.
  <a href="/">About tasuki</a>
</div>`;

function render(source: string): void {
  const page = new DOMParser().parseFromString(source, "text/html");
  document.title = page.title;
  document.head.replaceChildren(
    ...[...page.head.children].map(function (node) {
      return document.adoptNode(node);
    }),
  );
  // 画面の STYLE を持たないページ（例外時や 404）でもテーマが外れないよう、/theme.css も足し直す
  for (const href of ["/theme.css", `${ENTRY}demo.css`]) {
    const style = document.createElement("link");
    style.rel = "stylesheet";
    style.href = href;
    document.head.append(style);
  }
  document.body.replaceWith(document.adoptNode(page.body));
  // 画面の中のリンクは / 始まりなので、新しいタブで開いても届くよう /demo/# を付ける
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
}

/**
 * 画面に依頼してその結果を描き、push なら URL を履歴に足す。リダイレクトは辿り、辿った先を履歴に足す。
 * リダイレクトしない POST（テスト実行など）は、再読み込みで送り直さないよう URL を変えない。
 */
async function show(request: Request, push: boolean): Promise<void> {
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
    if (push) {
      window.history.pushState(null, "", toBrowserPath(url));
    }
  } catch (error) {
    render(`<!doctype html><title>Error</title><p>${String(error).replaceAll("<", "&lt;")}</p>`);
  }
}

function current(): Request {
  return new Request(toAppUrl(new URL(location.href)) ?? new URL("/", location.origin));
}

document.addEventListener("click", function (event) {
  const link = (event.target as Element | null)?.closest("a");
  if (link === null || link === undefined) {
    return;
  }
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return;
  }
  const target = toAppUrl(new URL(link.href));
  if (target === null) {
    return;
  }
  event.preventDefault();
  void show(new Request(target), true);
});

document.addEventListener("submit", function (event) {
  const form = event.target as HTMLFormElement;
  const submitter = event.submitter as HTMLButtonElement | null;
  const action = submitter?.getAttribute("formaction") ?? form.getAttribute("action") ?? "";
  const target = toAppUrl(new URL(action, location.href));
  if (target === null) {
    return;
  }
  event.preventDefault();
  // 画面のフォームにファイルの入力は無いが、念のため文字列の値だけを送る
  const fields = [...new FormData(form, submitter)].flatMap(function ([key, value]) {
    return typeof value === "string" ? [[key, value]] : [];
  });
  void show(new Request(target, { method: "POST", body: new URLSearchParams(fields) }), false);
});

window.addEventListener("popstate", function () {
  return void show(current(), false);
});

void show(current(), false);
