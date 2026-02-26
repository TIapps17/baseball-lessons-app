export type LessonRowRaw = {
  id: string;
  user_id: string;
  created_at: string;
  payment_status: string | null;
  status: string | null;
  slot_id: string | null;
  slot: { start_time: string; end_time: string } | { start_time: string; end_time: string }[] | null;
  product: { title: string | null; price_cents: number | null } | { title: string | null; price_cents: number | null }[] | null;
};

export type LessonRow = {
  id: string;
  user_id: string;
  created_at: string;
  payment_status: string | null;
  status: string | null;
  slot_id: string | null;
  slot: { start_time: string; end_time: string } | null;
  product: { title: string | null; price_cents: number | null } | null;
};

export type Slot = {
  id: string;
  start_time: string;
  end_time: string;
  is_bookable: boolean;
};

export type MonthCursor = {
  year: number;
  month: number;
};

export type CalendarCell = {
  key: string;
  dateKey: string | null;
  day: number | null;
};
