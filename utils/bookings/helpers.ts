import type {
  BookableSlot,
  CalendarCell,
  DurationMinutes,
  PendingBooking,
  PendingBookingRow,
  Product,
} from "./types";

export function normalizeBooking(row: PendingBookingRow): PendingBooking {
  const slot = Array.isArray(row.slot) ? row.slot[0] ?? null : row.slot ?? null;
  const product = Array.isArray(row.product) ? row.product[0] ?? null : row.product ?? null;
  return {
    ...row,
    slot,
    product,
  };
}

export function inferProductDurationMinutes(title: string | null): DurationMinutes | null {
  const normalized = (title ?? "").toLowerCase();
  if (/\b60\b/.test(normalized) || /1\s*hour/.test(normalized) || /one\s*hour/.test(normalized)) {
    return 60;
  }
  if (/\b30\b/.test(normalized) || /half\s*hour/.test(normalized)) {
    return 30;
  }
  return null;
}

export function toDurationMinutes(value: number | null | undefined): DurationMinutes | null {
  if (value === 30 || value === 60) return value;
  return null;
}

export function splitIntoWeeks(cells: CalendarCell[]) {
  const weeks: CalendarCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return weeks;
}

export function getSlotDurationMinutes(slot: BookableSlot) {
  const startMs = new Date(slot.start_time).getTime();
  const endMs = new Date(slot.end_time).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return 30;
  }
  return Math.round((endMs - startMs) / 60000);
}

export function buildProductByDuration(lessonProducts: Product[]) {
  const byDuration: Record<DurationMinutes, Product | null> = {
    30: null,
    60: null,
  };

  for (const product of lessonProducts) {
    const inferred = toDurationMinutes(product.duration_minutes)
      ?? inferProductDurationMinutes(product.title);
    if (inferred && !byDuration[inferred]) {
      byDuration[inferred] = product;
    }
  }

  return byDuration;
}
