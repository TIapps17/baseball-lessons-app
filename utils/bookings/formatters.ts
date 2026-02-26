import {
  MOUNTAIN_TIME_ZONE,
  WEEKDAY_INDEX,
} from "./constants";
import type { MonthCursor } from "./types";

const MOUNTAIN_DATE_TIME_PARTS_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: MOUNTAIN_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const MOUNTAIN_TIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: MOUNTAIN_TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

const MOUNTAIN_DATE_LABEL_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: MOUNTAIN_TIME_ZONE,
  weekday: "short",
  month: "short",
  day: "numeric",
});

const MOUNTAIN_MONTH_LABEL_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: MOUNTAIN_TIME_ZONE,
  month: "long",
  year: "numeric",
});

const MOUNTAIN_WEEKDAY_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: MOUNTAIN_TIME_ZONE,
  weekday: "short",
});

const LESSON_DATE_TIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: MOUNTAIN_TIME_ZONE,
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export function padTwo(value: number) {
  return String(value).padStart(2, "0");
}

export function buildDateKey(year: number, month: number, day: number) {
  return `${year}-${padTwo(month)}-${padTwo(day)}`;
}

export function parseDateKey(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map((part) => Number(part));
  return { year, month, day };
}

export function getMountainDateTimeParts(date: Date) {
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;

  for (const part of MOUNTAIN_DATE_TIME_PARTS_FORMATTER.formatToParts(date)) {
    if (part.type === "year") year = Number(part.value);
    if (part.type === "month") month = Number(part.value);
    if (part.type === "day") day = Number(part.value);
    if (part.type === "hour") hour = Number(part.value);
    if (part.type === "minute") minute = Number(part.value);
  }

  return { year, month, day, hour, minute };
}

export function getMountainDateKeyFromIso(iso: string) {
  const parts = getMountainDateTimeParts(new Date(iso));
  return buildDateKey(parts.year, parts.month, parts.day);
}

export function getMountainStartMinutesFromIso(iso: string) {
  const parts = getMountainDateTimeParts(new Date(iso));
  return parts.hour * 60 + parts.minute;
}

export function formatMountainTime(iso: string) {
  return MOUNTAIN_TIME_FORMATTER.format(new Date(iso));
}

export function formatMountainDateLabel(dateKey: string) {
  const { year, month, day } = parseDateKey(dateKey);
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  return MOUNTAIN_DATE_LABEL_FORMATTER.format(date);
}

export function formatMountainMonthLabel(cursor: MonthCursor) {
  const date = new Date(Date.UTC(cursor.year, cursor.month - 1, 1, 12));
  return MOUNTAIN_MONTH_LABEL_FORMATTER.format(date);
}

export function getMountainWeekdayIndex(year: number, month: number, day: number) {
  const weekday = MOUNTAIN_WEEKDAY_FORMATTER.format(
    new Date(Date.UTC(year, month - 1, day, 12)),
  );
  return WEEKDAY_INDEX[weekday] ?? 0;
}

export function getDaysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addMonths(cursor: MonthCursor, delta: number): MonthCursor {
  const moved = new Date(Date.UTC(cursor.year, cursor.month - 1 + delta, 1, 12));
  return { year: moved.getUTCFullYear(), month: moved.getUTCMonth() + 1 };
}

export function monthToKey(cursor: MonthCursor) {
  return `${cursor.year}-${padTwo(cursor.month)}`;
}

export function dateKeyToMonth(dateKey: string): MonthCursor {
  const { year, month } = parseDateKey(dateKey);
  return { year, month };
}

export function getTodayMountainDateKey() {
  const now = getMountainDateTimeParts(new Date());
  return buildDateKey(now.year, now.month, now.day);
}

export function compareDateKeys(a: string, b: string) {
  return a.localeCompare(b);
}

export function isBeforeDateKey(a: string, b: string) {
  return compareDateKeys(a, b) < 0;
}

export function formatMoney(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

export function formatWhen(iso: string) {
  return LESSON_DATE_TIME_FORMATTER.format(new Date(iso));
}
