export const MOUNTAIN_TIME_ZONE = "America/Denver";
export const BUSINESS_START_MINUTES = 8 * 60; // 8:00 AM
export const BUSINESS_END_MINUTES = 17 * 60; // 5:00 PM
export const MIN_BOOKING_DATE_KEY = "2026-02-01";
export const MIN_BOOKING_DATE_LABEL = "February 1, 2026";
export const MIN_BOOKING_START_ISO = `${MIN_BOOKING_DATE_KEY}T00:00:00-07:00`;
export const SLOT_PAGE_SIZE = 1000;
export const MAX_SLOT_ROWS = 10000;

export const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};
