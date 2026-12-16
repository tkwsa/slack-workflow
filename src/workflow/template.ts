import type { JsonObject, JsonValue } from "./schema.ts";

const PATH = String.raw`([\w.-]+)`;
const PLACEHOLDER = new RegExp(String.raw`\{\{\s*${PATH}\s*(?:\|\s*(\w+)\s*)?\}\}`, "g");

export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** `steps.fetch.body.status` のようなドット区切りのパスで値を取り出す */
export function lookup(context: JsonObject, path: string): JsonValue | undefined {
  let current: JsonValue | undefined = context;
  for (const key of path.split(".")) {
    if (Array.isArray(current)) {
      current = current[Number(key)];
    } else if (isObject(current)) {
      // constructor や __proto__ などの継承したキーは引かない
      current = Object.hasOwn(current, key) ? current[key] : undefined;
    } else {
      return undefined;
    }
  }
  return current;
}

function stringify(value: JsonValue | undefined): string {
  if (value === undefined || value === null) {
    return "";
  }
  if (typeof value === "string") {
    return value;
  }
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

const FILTERS: Record<string, (value: JsonValue | undefined) => string> = {
  /** URL のクエリやパスに埋め込む */
  url(value) {
    return encodeURIComponent(stringify(value));
  },
  /** JSON の値として埋め込む（文字列なら引用符付き） */
  json(value) {
    return JSON.stringify(value ?? null);
  },
};

/**
 * `{{ path }}` を context の値で置き換える。値が文字列以外なら JSON にする。
 * `{{ path | url }}` `{{ path | json }}` で埋め込み先に合わせてエスケープする。
 */
export function render(template: string, context: JsonObject): string {
  return template.replace(PLACEHOLDER, function (_match, path: string, filter: string | undefined) {
    const value = lookup(context, path);
    if (filter === undefined) {
      return stringify(value);
    }
    const apply = FILTERS[filter];
    if (apply === undefined) {
      throw new Error(`不明なフィルタ「${filter}」（url / json が使える）`);
    }
    return apply(value);
  });
}

const SINGLE_PLACEHOLDER = new RegExp(String.raw`^\{\{\s*${PATH}\s*\}\}$`);

/**
 * 値の中の文字列をテンプレートとして描画する（オブジェクトや配列は中まで辿る）。
 * フィルタ無しの `{{ path }}` だけの文字列は、文字列にせず元の値をそのまま返す
 * （配列やオブジェクト、数値を形を保ったまま取り出すため）。
 */
export function resolve(value: JsonValue, context: JsonObject): JsonValue {
  if (typeof value === "string") {
    const single = SINGLE_PLACEHOLDER.exec(value);
    // 元の値を共有すると、`{{ steps }}` のような参照で出力が自分自身を含んでしまうのでコピーする
    if (single?.[1] !== undefined) {
      return structuredClone(lookup(context, single[1]) ?? null);
    }
    return render(value, context);
  }
  if (Array.isArray(value)) {
    return value.map(function (item) {
      return resolve(item, context);
    });
  }
  if (isObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(function ([key, item]) {
        return [key, resolve(item, context)];
      }),
    );
  }
  return value;
}
