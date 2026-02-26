import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const RESCHEDULE_CUTOFF_HOURS = 24;
const RESCHEDULE_CUTOFF_MS = RESCHEDULE_CUTOFF_HOURS * 60 * 60 * 1000;

type Body = {
  booking_id: string;
  user_id: string;
  new_slot_id: string;
};

function json(status: number, data: unknown) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "authorization, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
    },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return json(200, { ok: true });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("ANON_KEY");

    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      return json(500, { error: "Missing Supabase env vars" });
    }

    const authHeader = req.headers.get("Authorization") ?? "";

    const sbAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });

    const sbUser = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });

    const { data: authData } = await sbUser.auth.getUser();
    if (!authData?.user) {
      return json(401, { error: "Invalid user session" });
    }

    const body = (await req.json()) as Body;

    if (!body.booking_id || !body.user_id || !body.new_slot_id) {
      return json(400, { error: "booking_id, user_id, and new_slot_id are required" });
    }

    if (authData.user.id !== body.user_id) {
      return json(403, { error: "User mismatch" });
    }

    const { data: booking, error: bookingLookupErr } = await sbAdmin
      .from("bookings")
      .select("id,user_id,status,payment_status,slot_id")
      .eq("id", body.booking_id)
      .single();

    if (bookingLookupErr) {
      return json(500, { error: bookingLookupErr.message });
    }

    if (!booking) {
      return json(404, { error: "Booking not found" });
    }

    if (booking.user_id !== body.user_id) {
      return json(403, { error: "Not your booking" });
    }

    if (booking.status === "cancelled") {
      return json(400, { error: "Cannot reschedule a cancelled booking" });
    }

    if (booking.slot_id === body.new_slot_id) {
      return json(400, { error: "Target slot must be different from current slot" });
    }

    if (!booking.slot_id) {
      return json(400, { error: "Booking is missing current slot_id" });
    }

    const { data: currentSlot, error: currentSlotErr } = await sbAdmin
      .from("availability_slots")
      .select("id,start_time")
      .eq("id", booking.slot_id)
      .maybeSingle();

    if (currentSlotErr) {
      return json(500, { error: currentSlotErr.message });
    }

    if (!currentSlot) {
      return json(404, { error: "Current booked slot not found" });
    }

    const currentSlotStartMs = new Date(currentSlot.start_time).getTime();
    if (!Number.isFinite(currentSlotStartMs)) {
      return json(500, { error: "Invalid current slot start_time on booking" });
    }

    const msUntilCurrentStart = currentSlotStartMs - Date.now();
    if (msUntilCurrentStart <= 0) {
      return json(400, { error: "Lesson has already started and cannot be rescheduled." });
    }

    if (msUntilCurrentStart < RESCHEDULE_CUTOFF_MS) {
      return json(400, {
        error: `Rescheduling closes ${RESCHEDULE_CUTOFF_HOURS} hours before lesson start.`,
      });
    }

    const { data: slot, error: slotLookupErr } = await sbAdmin
      .from("availability_slots")
      .select("id,start_time,is_bookable")
      .eq("id", body.new_slot_id)
      .single();

    if (slotLookupErr) {
      return json(500, { error: slotLookupErr.message });
    }

    if (!slot) {
      return json(404, { error: "Target slot not found" });
    }

    if (!slot.is_bookable) {
      return json(400, { error: "Target slot is not bookable" });
    }

    const { data: conflictingBooking, error: conflictLookupErr } = await sbAdmin
      .from("bookings")
      .select("id")
      .eq("slot_id", body.new_slot_id)
      .neq("status", "cancelled")
      .limit(1)
      .maybeSingle();

    if (conflictLookupErr) {
      return json(500, { error: conflictLookupErr.message });
    }

    if (conflictingBooking) {
      return json(400, { error: "Target slot is already booked" });
    }

    if (new Date(slot.start_time).getTime() <= Date.now()) {
      return json(400, { error: "Target slot must be in the future" });
    }

    const primaryBookingUpdate = await sbAdmin
      .from("bookings")
      .update({
        slot_id: body.new_slot_id,
        rescheduled_from_slot_id: booking.slot_id,
        rescheduled_at: new Date().toISOString(),
      })
      .eq("id", body.booking_id);

    if (primaryBookingUpdate.error) {
      const missingLifecycleColumn = /(rescheduled_at|rescheduled_from_slot_id)/i.test(
        primaryBookingUpdate.error.message,
      );

      if (!missingLifecycleColumn) {
        return json(500, { error: primaryBookingUpdate.error.message });
      }

      // Backward-compatible fallback for environments missing reschedule lifecycle columns.
      const fallbackBookingUpdate = await sbAdmin
        .from("bookings")
        .update({
          slot_id: body.new_slot_id,
        })
        .eq("id", body.booking_id);

      if (fallbackBookingUpdate.error) {
        return json(500, { error: fallbackBookingUpdate.error.message });
      }
    }

    const { error: newSlotErr } = await sbAdmin
      .from("availability_slots")
      .update({ is_bookable: false })
      .eq("id", body.new_slot_id);

    if (newSlotErr) {
      return json(500, { error: newSlotErr.message });
    }

    if (booking.slot_id) {
      const { error: oldSlotErr } = await sbAdmin
        .from("availability_slots")
        .update({ is_bookable: true })
        .eq("id", booking.slot_id);

      if (oldSlotErr) {
        return json(500, { error: oldSlotErr.message });
      }
    }

    return json(200, { ok: true, booking_id: body.booking_id, new_slot_id: body.new_slot_id });
  } catch (e) {
    return json(500, { error: (e as Error).message });
  }
});
