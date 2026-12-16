import { createDemoApp } from "./app.ts";
import { render, toAppUrl, toBrowserPath } from "./page.ts";

/** ビルド時に src/demo/workflows/*.yaml から埋め込む（id → YAML） */
declare const DEMO_WORKFLOWS: Record<string, string>;

const MAX_REDIRECTS = 5;

const { app } = await createDemoApp(DEMO_WORKFLOWS);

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
