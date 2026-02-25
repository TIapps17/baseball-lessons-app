import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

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
    const anonKey = Deno.env.get("ANON_KEY") ?? "";

    if (!supabaseUrl || !serviceRoleKey) {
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

    const { data: booking } = await sbAdmin
      .from("bookings")
      .select("id,user_id,status,payment_status,slot_id")
      .eq("id", body.booking_id)
      .single();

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

    const { data: slot } = await sbAdmin
      .from("availability_slots")
      .select("id,start_time,is_bookable")
      .eq("id", body.new_slot_id)
      .single();

    if (!slot) {
      return json(404, { error: "Target slot not found" });
    }

    if (!slot.is_bookable) {
      return json(400, { error: "Target slot is not bookable" });
    }

    const { data: conflictingBooking } = await sbAdmin
      .from("bookings")
      .select("id")
      .eq("slot_id", body.new_slot_id)
      .neq("status", "cancelled")
      .limit(1)
      .maybeSingle();

    if (conflictingBooking) {
      return json(400, { error: "Target slot is already booked" });
    }

    if (new Date(slot.start_time).getTime() <= Date.now()) {
      return json(400, { error: "Target slot must be in the future" });
    }

    const { error: bookingErr } = await sbAdmin
      .from("bookings")
      .update({
        slot_id: body.new_slot_id,
        rescheduled_from_slot_id: booking.slot_id,
        rescheduled_at: new Date().toISOString(),
      })
      .eq("id", body.booking_id);

    if (bookingErr) {
      return json(500, { error: bookingErr.message });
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
