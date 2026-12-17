// LP（site/）とブラウザで動くデモ（src/demo/browser.ts）を site-dist/ に書き出す。
// --serve を付けると、書き出したものを手元で配る
import { cp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type BuildOptions, build, context } from "esbuild";
import { THEME_CSS } from "../src/ui/theme.ts";
import { readAllFiles } from "../src/workflow/store-files.ts";
import { directoryFiles } from "../src/workflow/store-fs.ts";

const OUT = "site-dist";
const PARTIALS = join("site", "partials");
// lint の行数に収まるよう分けたスタイル。style.css が @import で読み、1 ファイルにまとめて配る
const STYLES = join("site", "css");
// LP の長い節は site/partials/ に分けて置き、index.html のこの行に差し込む（site/ をそのまま開いても節は出ない）
const INCLUDE = /^[ \t]*<!-- include: ([\w-]+\.html) -->$/gm;

async function expandIncludes(page: string): Promise<string> {
  const parts = new Map(
    await Promise.all(
      [...page.matchAll(INCLUDE)].map(async function (match) {
        // 一致したなら名前の組は必ずある
        const name = match[1] ?? "";
        return [name, (await readFile(join(PARTIALS, name), "utf8")).trimEnd()] as const;
      }),
    ),
  );
  const expanded = page.replace(INCLUDE, function (_line, name: string) {
    return parts.get(name) ?? "";
  });
  // 目印の書き間違いで節が黙って消えないよう、展開しきれなかった目印があれば止める
  if (/<!--\s*include:/.test(expanded)) {
    throw new Error(
      "index.html に展開できない include の目印がある（<!-- include: name.html --> の 1 行で書く）",
    );
  }
  return expanded;
}

// デモには英語の画面に合わせた英語のワークフローを埋め込む
const workflows = await readAllFiles(directoryFiles("src/demo/workflows"));

await rm(OUT, { recursive: true, force: true });
await cp("site", OUT, {
  recursive: true,
  filter(source) {
    return source !== PARTIALS && source !== STYLES;
  },
});
await writeFile(
  join(OUT, "index.html"),
  await expandIncludes(await readFile(join("site", "index.html"), "utf8")),
);
await build({ entryPoints: ["site/style.css"], outfile: join(OUT, "style.css"), bundle: true });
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
