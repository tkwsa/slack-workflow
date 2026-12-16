import type { JsonObject, LeafStep } from "../schema.ts";
import { render } from "../template.ts";
import type { EngineDeps } from "./deps.ts";
import { StepError, type StepOutcome } from "./runtime.ts";

const UNIX_SECONDS = /^\d+(\.\d+)?$/;
/** 時差を書いた ISO 8601（末尾が Z か ±hh:mm） */
const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:?\d{2})$/i;

/**
 * 時差付きの ISO 8601 か、UNIX 秒（Slack の ts の形も含む）を読む。
 * 時差の無い日時はサーバー（デモでは見ている人）の時刻で読まれてずれるので受け付けない
 */
function parseDate(text: string): Date | null {
  const trimmed = text.trim();
  if (UNIX_SECONDS.test(trimmed)) {
    return new Date(Number(trimmed) * 1000);
  }
  if (!ISO_WITH_OFFSET.test(trimmed)) {
    return null;
  }
  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** 日時をタイムゾーンの暦に直し、テンプレートで組み立てやすい形にする */
function describeDate(date: Date, timezone: string): JsonObject {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map(function (part) {
        return [part.type, part.value];
      }),
  );
  const ymd = `${parts.year}-${parts.month}-${parts.day}`;
  const hm = `${parts.hour}:${parts.minute}`;
  return {
    iso: date.toISOString(),
    unix: Math.floor(date.getTime() / 1000),
    timezone,
    date: ymd,
    time: hm,
    datetime: `${ymd} ${hm}`,
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    weekday: parts.weekday ?? "",
  };
}

const UNIT_MS = { days: 86_400_000, hours: 3_600_000, minutes: 60_000, seconds: 1000 } as const;

type DatetimeStep = Extract<LeafStep, { type: "datetime" }>;

function currentDate(): Date {
  return new Date();
}

export function runDatetime(
  step: DatetimeStep,
  context: JsonObject,
  deps: EngineDeps,
): StepOutcome {
  const value = step.value === undefined ? undefined : render(step.value, context);
  const input: JsonObject = {
    value: value ?? null,
    timezone: step.timezone,
    ...(step.add === undefined ? {} : { add: step.add }),
  };
  const base = value === undefined ? (deps.now ?? currentDate)() : parseDate(value);
  if (base === null) {
    throw new StepError(
      `日時として読めない「${value}」（Z や +09:00 付きの ISO 8601 か UNIX 秒にする）`,
      input,
    );
  }
  // 足すのは経過時間なので、夏時間の切り替えをまたぐと暦の上では 1 時間ずれる
  const offset = Object.entries(step.add ?? {}).reduce(function (sum, [unit, amount]) {
    return sum + UNIT_MS[unit as keyof typeof UNIT_MS] * (amount ?? 0);
  }, 0);
  const date = new Date(base.getTime() + offset);
  if (Number.isNaN(date.getTime())) {
    throw new StepError("日時が扱える範囲を超える", input);
  }
  return { input, output: describeDate(date, step.timezone) };
}
