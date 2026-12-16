// デモの画面を、ブラウザの URL と文書に写す

// 画面の中のパスは URL のハッシュに置く（/demo/#/workflows/hello）。
// 配信側に「/demo 以下はすべて入口を返す」設定が要らず、深いリンクや再読み込みもそのまま効く
export const ENTRY = "/demo/";
const BASE = `${ENTRY}#`;

/** デモの中を指す URL（/demo/#/...）なら、画面の中のパスにする */
export function toAppUrl(url: URL): URL | null {
  if (url.origin !== location.origin || url.pathname !== ENTRY) {
    return null;
  }
  return new URL(url.hash.startsWith("#/") ? url.hash.slice(1) : "/", location.origin);
}

export function toBrowserPath(url: URL): string {
  return `${BASE}${url.pathname}${url.search}`;
}

const BANNER = `<div class="demo-banner">
  <strong>Demo</strong> &mdash; running entirely in your browser. Slack posts, HTTP calls and LLM
  replies are simulated, and edits are lost on reload.
  <a href="/">About tasuki</a>
</div>`;

export function render(source: string): void {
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
