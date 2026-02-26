import { supabase } from "../../lib/supabase";
import { normalizeLesson } from "../../utils/lessons/helpers";
import type { LessonRow, LessonRowRaw, Slot } from "../../utils/lessons/types";

export async function getCurrentUserIdForLessons() {
  const { data: userData, error } = await supabase.auth.getUser();
  if (error) throw new Error(error.message);
  return userData.user?.id ?? null;
}

export async function fetchPaidLessons(userId: string): Promise<LessonRow[]> {
  const { data, error } = await supabase
    .from("bookings")
    .select(`
      id,
      user_id,
      created_at,
      status,
      payment_status,
      slot_id,
      slot:availability_slots!bookings_slot_id_fkey ( start_time, end_time ),
      product:lesson_products ( title, price_cents )
    `)
    .eq("user_id", userId)
    .eq("payment_status", "paid")
    .neq("status", "cancelled")
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return ((data ?? []) as LessonRowRaw[]).map(normalizeLesson);
}

export async function fetchFutureBookableSlots(excludeSlotId?: string | null): Promise<Slot[]> {
  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from("availability_slots")
    .select("id,start_time,end_time,is_bookable")
    .eq("is_bookable", true)
    .gt("start_time", nowIso)
    .order("start_time", { ascending: true });

  if (error) throw new Error(error.message);

  const slots = (data ?? []) as Slot[];
  return slots.filter((slot) => slot.id !== excludeSlotId);
}
