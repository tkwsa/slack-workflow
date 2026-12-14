import type { JsonObject, JsonValue } from "./schema.ts";

const PLACEHOLDER = /\{\{\s*([\w.-]+)\s*(?:\|\s*(\w+)\s*)?\}\}/g;

export const isObject = (value: JsonValue | undefined): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** `steps.fetch.body.status` のようなドット区切りのパスで値を取り出す */
export const lookup = (context: JsonObject, path: string): JsonValue | undefined => {
  let current: JsonValue | undefined = context;
  for (const key of path.split(".")) {
    if (Array.isArray(current)) {
      current = current[Number(key)];
    } else if (isObject(current)) {
      current = current[key];
    } else {
      return undefined;
    }
  }
  return current;
};

const stringify = (value: JsonValue | undefined): string => {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  return typeof value === "object" ? JSON.stringify(value) : String(value);
};

const FILTERS: Record<string, (value: JsonValue | undefined) => string> = {
  /** URL のクエリやパスに埋め込む */
  url: (value) => encodeURIComponent(stringify(value)),
  /** JSON の値として埋め込む（文字列なら引用符付き） */
  json: (value) => JSON.stringify(value ?? null),
};

/**
 * `{{ path }}` を context の値で置き換える。値が文字列以外なら JSON にする。
 * `{{ path | url }}` `{{ path | json }}` で埋め込み先に合わせてエスケープする。
 */
export const render = (template: string, context: JsonObject): string =>
  template.replace(PLACEHOLDER, (_match, path: string, filter: string | undefined) => {
    const value = lookup(context, path);
    if (filter === undefined) return stringify(value);
    const apply = FILTERS[filter];
    if (apply === undefined) throw new Error(`不明なフィルタ「${filter}」（url / json が使える）`);
    return apply(value);
  });
