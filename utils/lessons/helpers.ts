import type { CalendarCell, LessonRow, LessonRowRaw } from "./types";

export function splitIntoWeeks(cells: CalendarCell[]) {
  const weeks: CalendarCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return weeks;
}

export function normalizeLesson(row: LessonRowRaw): LessonRow {
  const slot = Array.isArray(row.slot) ? row.slot[0] ?? null : row.slot ?? null;
  const product = Array.isArray(row.product) ? row.product[0] ?? null : row.product ?? null;
  return {
    ...row,
    slot,
    product,
  };
}
