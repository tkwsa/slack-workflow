import type { BuildOptions } from "esbuild";

/** Studio（React の画面）を 1 本の JS と CSS にまとめる共通の設定。entry・出力先・埋め込む値は呼ぶ側で決める */
export function studioBuildOptions(
  entry: string,
  outfile: string,
  dev: boolean,
  define: Record<string, string> = {},
): BuildOptions {
  return {
    entryPoints: [entry],
    outfile,
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2023",
    jsx: "automatic",
    minify: !dev,
    // 手元で配るときだけ付ける（公開するファイルを小さく保つ）
    sourcemap: dev,
    define: {
      "process.env.NODE_ENV": JSON.stringify(dev ? "development" : "production"),
      ...define,
    },
    logLevel: "warning",
  };
}
