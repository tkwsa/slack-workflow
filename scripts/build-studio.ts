// サーバーが配る Studio を studio-dist/ に書き出す。--watch を付けると変更のたびに書き出し直す
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { build, context } from "esbuild";
import { studioBuildOptions } from "./studio-build.ts";

const OUT = "studio-dist";
const watch = process.argv.includes("--watch");
const options = studioBuildOptions("src/studio/main.tsx", join(OUT, "studio.js"), watch);

await rm(OUT, { recursive: true, force: true });
if (watch) {
  const ctx = await context(options);
  await ctx.watch();
  console.info(`[studio] ${OUT}/ を見張って書き出す`);
} else {
  await build(options);
  console.info(`[studio] ${OUT}/ に書き出した`);
}
