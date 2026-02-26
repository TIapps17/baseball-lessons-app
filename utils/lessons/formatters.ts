import { APP_TIME_ZONE } from "./constants";
import type { MonthCursor } from "./types";

const LESSON_DATE_TIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIME_ZONE,
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const LESSON_TIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
});

const MOUNTAIN_DATE_TIME_PARTS_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const MOUNTAIN_MONTH_LABEL_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIME_ZONE,
  month: "long",
  year: "numeric",
});

const MOUNTAIN_DATE_LABEL_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIME_ZONE,
  weekday: "short",
  month: "short",
  day: "numeric",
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

export function formatMountainMonthLabel(cursor: MonthCursor) {
  const date = new Date(Date.UTC(cursor.year, cursor.month - 1, 1, 12));
  return MOUNTAIN_MONTH_LABEL_FORMATTER.format(date);
}

export function formatMountainDateLabel(dateKey: string) {
  const { year, month, day } = parseDateKey(dateKey);
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  return MOUNTAIN_DATE_LABEL_FORMATTER.format(date);
}

export function getDaysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function getWeekdayIndex(year: number, month: number, day: number) {
  return new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay();
}

export function monthToKey(cursor: MonthCursor) {
  return `${cursor.year}-${padTwo(cursor.month)}`;
}

export function dateKeyToMonth(dateKey: string): MonthCursor {
  const { year, month } = parseDateKey(dateKey);
  return { year, month };
}

export function addMonths(cursor: MonthCursor, delta: number) {
  const moved = new Date(Date.UTC(cursor.year, cursor.month - 1 + delta, 1, 12));
  return {
    year: moved.getUTCFullYear(),
    month: moved.getUTCMonth() + 1,
  };
}

export function formatWhen(iso: string) {
  return LESSON_DATE_TIME_FORMATTER.format(new Date(iso));
}

export function formatTime(iso: string) {
  return LESSON_TIME_FORMATTER.format(new Date(iso));
}

export function getHoursUntilStart(iso: string) {
  return (new Date(iso).getTime() - Date.now()) / 3600000;
}
