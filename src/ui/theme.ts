import {
  WANOIRO_HEX,
  WANOIRO_THEMES,
  type WanoiroId,
  type WanoiroThemeId,
  type WanoiroThemeToken,
} from "wanoiro";

// 色は wanoiro（https://wanoiro.tkwsa.dev）のテーマから取る。OS の設定に合わせ、ライトは Minori、ダークは Homura。
// 変数名は wanoiro/css の data-wanoiro-theme と同じ --wanoiro-<token>。属性の切り替えに JS が要らないよう、
// テーマのトークンをメディアクエリで出し分ける
const LIGHT_THEME: WanoiroThemeId = "minori";
const DARK_THEME: WanoiroThemeId = "homura";

const toKebab = (token: string): string =>
  token.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

const declarations = (id: WanoiroThemeId): string => {
  const theme = WANOIRO_THEMES.find((candidate) => candidate.id === id);
  if (theme === undefined) throw new Error(`wanoiro にテーマ ${id} が無い`);
  const entries = Object.entries(theme.colors) as [WanoiroThemeToken, WanoiroId][];
  return entries
    .map(([token, color]) => `--wanoiro-${toKebab(token)}: ${WANOIRO_HEX[color]};`)
    .join(" ");
};

/** テーマのトークンを --wanoiro-* として定義し、ページの地と文字を塗る CSS（画面・デモ・LP で共通） */
export const THEME_CSS = `:root { color-scheme: light dark; ${declarations(LIGHT_THEME)} }
@media (prefers-color-scheme: dark) { :root { ${declarations(DARK_THEME)} } }
body { background: var(--wanoiro-background); color: var(--wanoiro-foreground); }`;
