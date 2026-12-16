import { THEME_CSS } from "./theme.ts";

// 色は wanoiro のテーマのトークン（theme.ts）で塗る
export const STYLE = `
${THEME_CSS}
* { box-sizing: border-box; }
body { font-family: system-ui, sans-serif; margin: 0 auto; max-width: 1100px; padding: 1.5rem; line-height: 1.5; }
a { color: inherit; }
header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid var(--wanoiro-border); margin-bottom: 1.5rem; }
header h1 { font-size: 1.2rem; margin: 0 0 .5rem; }
h2 { font-size: 1.05rem; margin-top: 2rem; }
table { border-collapse: collapse; width: 100%; }
th, td { text-align: left; padding: .4rem .6rem; border-bottom: 1px solid var(--wanoiro-border); vertical-align: top; }
th { font-weight: 600; font-size: .85rem; color: var(--wanoiro-muted); }
code, pre, textarea { font-family: ui-monospace, monospace; font-size: .85rem; }
pre { margin: 0; white-space: pre-wrap; word-break: break-all; }
textarea { width: 100%; padding: .6rem; border: 1px solid var(--wanoiro-border); border-radius: 6px; background: transparent; color: inherit; }
button { font: inherit; padding: .4rem 1rem; border-radius: 6px; border: 1px solid var(--wanoiro-border); background: transparent; color: inherit; cursor: pointer; }
button.primary { background: var(--wanoiro-accent); border-color: var(--wanoiro-accent); color: var(--wanoiro-on-accent); }
.muted { color: var(--wanoiro-muted); font-size: .85rem; }
.badge { display: inline-block; padding: 0 .45rem; border-radius: 999px; border: 1px solid var(--wanoiro-border); font-size: .75rem; }
.succeeded { color: var(--wanoiro-success); } .failed { color: var(--wanoiro-error); } .skipped { color: var(--wanoiro-muted); }
.flow { display: flex; flex-wrap: wrap; align-items: stretch; gap: .5rem; }
.flow .node { border: 1px solid var(--wanoiro-border); border-radius: 8px; padding: .5rem .75rem; min-width: 10rem; max-width: 20rem; }
.flow .node.trigger { border-style: dashed; }
.flow .arrow { align-self: center; color: var(--wanoiro-muted); }
.flow .node dl { margin: .25rem 0 0; font-size: .8rem; }
.flow .node dt { color: var(--wanoiro-muted); }
.flow .node dd { margin: 0 0 .2rem; word-break: break-all; }
.flow .node .flow { margin-top: .4rem; }
.flow .node .node { min-width: 8rem; }
.iteration { margin: .4rem 0 0 .5rem; padding-left: .5rem; border-left: 2px solid var(--wanoiro-border); }
.grid { display: grid; grid-template-columns: 2fr 1fr; gap: 1rem; }
.notice { padding: .5rem .75rem; border-radius: 6px; border: 1px solid var(--wanoiro-success); }
.errors { padding: .5rem .75rem; border-radius: 6px; border: 1px solid var(--wanoiro-error); }
.errors ul { margin: 0; padding-left: 1.2rem; }
.actions { display: flex; gap: .5rem; margin-top: .75rem; }
details summary { cursor: pointer; }
`;
