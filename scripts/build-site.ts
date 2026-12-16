// LP（site/）とブラウザで動くデモ（src/demo/browser.ts）を site-dist/ に書き出す。
// --serve を付けると、書き出したものを手元で配る
import { cp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type BuildOptions, build, context } from "esbuild";
import { THEME_CSS } from "../src/ui/theme.ts";
import { readAllFiles } from "../src/workflow/store-files.ts";
import { directoryFiles } from "../src/workflow/store-fs.ts";

const OUT = "site-dist";

// デモには英語の画面に合わせた英語のワークフローを埋め込む
const workflows = await readAllFiles(directoryFiles("src/demo/workflows"));

await rm(OUT, { recursive: true, force: true });
await cp("site", OUT, { recursive: true });
// LP とデモの読み込み中の画面が使う wanoiro のテーマ（画面と同じトークン）
await writeFile(join(OUT, "theme.css"), `${THEME_CSS}\n`);

const options: BuildOptions = {
  entryPoints: ["src/demo/browser.ts"],
  outfile: join(OUT, "demo", "app.js"),
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2023",
  minify: true,
  // 手元で配るときだけ付ける（公開するファイルを小さく保つ）
  sourcemap: process.argv.includes("--serve"),
  define: { DEMO_WORKFLOWS: JSON.stringify(workflows) },
};

if (process.argv.includes("--serve")) {
  const ctx = await context(options);
  const { port } = await ctx.serve({ servedir: OUT, host: "127.0.0.1" });
  console.info(`[site] http://127.0.0.1:${port}/`);
} else {
  await build(options);
  console.info(`[site] ${OUT}/ に書き出した`);
}
