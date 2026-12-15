// LP（site/）とブラウザで動くデモ（src/demo/browser.ts）を site-dist/ に書き出す。
// --serve を付けると、書き出したものを手元で配る（/demo 以下の深いパスもデモの入口に返す）
import { cp, rm } from "node:fs/promises";
import { join } from "node:path";
import { type BuildOptions, build, context } from "esbuild";
import { readAllFiles } from "../src/workflow/store.ts";
import { directoryFiles } from "../src/workflow/store-fs.ts";

const OUT = "site-dist";

const workflows = await readAllFiles(directoryFiles("workflows"));

await rm(OUT, { recursive: true, force: true });
await cp("site", OUT, { recursive: true });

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
  const { port } = await ctx.serve({
    servedir: OUT,
    host: "127.0.0.1",
    fallback: join(OUT, "demo", "index.html"),
  });
  console.info(`[site] http://127.0.0.1:${port}/`);
} else {
  await build(options);
  console.info(`[site] ${OUT}/ に書き出した`);
}
