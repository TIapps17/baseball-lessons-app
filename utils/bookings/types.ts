export type PendingBookingRow = {
  id: string;
  user_id: string;
  status: string | null;
  payment_status: string | null;
  created_at: string;
  stripe_checkout_session_id: string | null;
  slot:
    | { start_time: string; end_time: string }
    | { start_time: string; end_time: string }[]
    | null;
  product:
    | { title: string | null; price_cents: number | null }
    | { title: string | null; price_cents: number | null }[]
    | null;
};

export type PendingBooking = {
  id: string;
  user_id: string;
  status: string | null;
  payment_status: string | null;
  created_at: string;
  stripe_checkout_session_id: string | null;
  slot: { start_time: string; end_time: string } | null;
  product: { title: string | null; price_cents: number | null } | null;
};

export type Product = {
  id: string;
  title: string | null;
  price_cents: number | null;
  duration_minutes?: number | null;
  product_kind?: string | null;
  active?: boolean | null;
};

export type BookableSlot = {
  id: string;
  start_time: string;
  end_time: string;
  is_bookable: boolean;
};

export type DurationMinutes = 30 | 60;

export type SlotView = BookableSlot & {
  dateKey: string;
  startMinutes: number;
  durationMinutes: number;
  displayTime: string;
};

export type CalendarCell = {
  key: string;
  dateKey: string | null;
  day: number | null;
};

export type MonthCursor = {
  year: number;
  month: number;
};
