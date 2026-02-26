import { publicSupabase, supabase } from "../../lib/supabase";
import {
  MAX_SLOT_ROWS,
  MIN_BOOKING_START_ISO,
  SLOT_PAGE_SIZE,
} from "../../utils/bookings/constants";
import { normalizeBooking } from "../../utils/bookings/helpers";
import type {
  BookableSlot,
  PendingBooking,
  PendingBookingRow,
  Product,
} from "../../utils/bookings/types";

type QueryResult<T> = {
  data: T;
  error: Error | null;
};

export async function getCurrentUserId() {
  const { data: userData } = await supabase.auth.getUser();
  return userData.user?.id ?? null;
}

export async function fetchPendingBookings(userId: string): Promise<PendingBooking[]> {
  const { data, error } = await supabase
    .from("bookings")
    .select(`
      id,
      user_id,
      status,
      payment_status,
      created_at,
      stripe_checkout_session_id,
      slot:availability_slots!bookings_slot_id_fkey ( start_time, end_time ),
      product:lesson_products ( title, price_cents )
    `)
    .eq("user_id", userId)
    .neq("payment_status", "paid")
    .neq("payment_status", "refunded")
    .neq("status", "cancelled")
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as PendingBookingRow[]).map(normalizeBooking);
}

export async function fetchActiveSingleLessonProducts(): Promise<QueryResult<Product[]>> {
  const { data, error } = await publicSupabase
    .from("lesson_products")
    .select("id,title,price_cents,duration_minutes,product_kind,active")
    .eq("active", true)
    .eq("product_kind", "single")
    .order("price_cents", { ascending: true });

  return {
    data: (data ?? []) as Product[],
    error: error ? new Error(error.message) : null,
  };
}

export async function fetchBookableSlots(): Promise<QueryResult<BookableSlot[]>> {
  const all: BookableSlot[] = [];
  let from = 0;

  while (from < MAX_SLOT_ROWS) {
    const to = from + SLOT_PAGE_SIZE - 1;
    const { data, error } = await publicSupabase
      .from("availability_slots")
      .select("id,start_time,end_time,is_bookable")
      .eq("is_bookable", true)
      .gte("start_time", MIN_BOOKING_START_ISO)
      .order("start_time", { ascending: true })
      .range(from, to);

    if (error) {
      return {
        data: [],
        error: new Error(error.message),
      };
    }

    const page = (data ?? []) as BookableSlot[];
    all.push(...page);

    if (page.length < SLOT_PAGE_SIZE) {
      break;
    }

    from += SLOT_PAGE_SIZE;
  }

  return {
    data: all,
    error: null,
  };
}
