import { useEffect, useState } from "react";

/** 画面の場所。URL のハッシュに置く（/#/workflows/hello）ので、サーバーにもデモにも入口は 1 つでいい */
export type Route =
  | { kind: "home" }
  | { kind: "new" }
  | { kind: "workflow"; id: string }
  | { kind: "run"; id: string };

export function parseRoute(hash: string): Route {
  const [kind, id] = hash.replace(/^#\/?/, "").split("/");
  if (kind === "new") {
    return { kind: "new" };
  }
  if (id === undefined || id === "" || (kind !== "workflows" && kind !== "runs")) {
    return { kind: "home" };
  }
  try {
    return { kind: kind === "workflows" ? "workflow" : "run", id: decodeURIComponent(id) };
  } catch {
    // 壊れたパーセント表記（#/workflows/%）は一覧へ
    return { kind: "home" };
  }
}

export function routeHref(route: Route): string {
  switch (route.kind) {
    case "home":
      return "#/";
    case "new":
      return "#/new";
    case "workflow":
      return `#/workflows/${encodeURIComponent(route.id)}`;
    case "run":
      return `#/runs/${encodeURIComponent(route.id)}`;
  }
}

export function navigate(route: Route): void {
  location.hash = routeHref(route);
}

/** 今の場所。戻る・進むやリンクで変わると描き直す */
export function useRoute(): Route {
  const [route, setRoute] = useState(function () {
    return parseRoute(location.hash);
  });
  useEffect(function followHash() {
    function update(): void {
      setRoute(parseRoute(location.hash));
    }
    window.addEventListener("hashchange", update);
    return function stopFollowing() {
      window.removeEventListener("hashchange", update);
    };
  }, []);
  return route;
}
