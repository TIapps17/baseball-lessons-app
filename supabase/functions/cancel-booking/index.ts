import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const CANCELLATION_REFUND_CUTOFF_HOURS = 24;
const CANCELLATION_REFUND_CUTOFF_MS = CANCELLATION_REFUND_CUTOFF_HOURS * 60 * 60 * 1000;

type Body = {
  booking_id: string;
  user_id: string;
  reason?: string | null;
};

type StripeSession = {
  id?: string;
  payment_intent?: string | null;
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

async function stripeGetSession(stripeSecretKey: string, sessionId: string) {
  const res = await fetch(`https://api.stripe.com/v1/checkout/sessions/${sessionId}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${stripeSecretKey}` },
  });

  const text = await res.text();
  let data: StripeSession | Record<string, unknown> = {};
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }

  return { ok: res.ok, status: res.status, data };
}

async function stripeCreateRefund(stripeSecretKey: string, paymentIntentId: string) {
  const params = new URLSearchParams();
  params.set("payment_intent", paymentIntentId);

  const res = await fetch("https://api.stripe.com/v1/refunds", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${stripeSecretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
  });

  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }

  return { ok: res.ok, status: res.status, data };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return json(200, { ok: true });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("ANON_KEY");
    const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY");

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

    if (!body.booking_id || !body.user_id) {
      return json(400, { error: "booking_id and user_id required" });
    }

    if (authData.user.id !== body.user_id) {
      return json(403, { error: "User mismatch" });
    }

    const { data: booking, error: bookingLookupErr } = await sbAdmin
      .from("bookings")
      .select("id,user_id,status,payment_status,slot_id,stripe_checkout_session_id")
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
      return json(200, { ok: true, already_cancelled: true });
    }

    if (!booking.slot_id) {
      return json(400, { error: "Booking is missing slot_id" });
    }

    const { data: slot, error: slotLookupErr } = await sbAdmin
      .from("availability_slots")
      .select("id,start_time")
      .eq("id", booking.slot_id)
      .maybeSingle();

    if (slotLookupErr) {
      return json(500, { error: slotLookupErr.message });
    }

    if (!slot) {
      return json(404, { error: "Booked slot not found" });
    }

    const slotStartMs = new Date(slot.start_time).getTime();
    if (!Number.isFinite(slotStartMs)) {
      return json(500, { error: "Invalid slot start_time on booking" });
    }

    const msUntilStart = slotStartMs - Date.now();
    if (msUntilStart <= 0) {
      return json(400, { error: "Lesson has already started and cannot be cancelled." });
    }

    const refundEligible = msUntilStart >= CANCELLATION_REFUND_CUTOFF_MS;

    let refunded = false;
    if (booking.payment_status === "paid" && refundEligible) {
      if (!stripeSecretKey) {
        return json(500, { error: "Missing STRIPE_SECRET_KEY for refunds" });
      }

      if (!booking.stripe_checkout_session_id) {
        return json(400, { error: "Missing stripe_checkout_session_id on paid booking" });
      }

      const stripeSession = await stripeGetSession(stripeSecretKey, booking.stripe_checkout_session_id);
      if (!stripeSession.ok) {
        return json(500, {
          error: "Failed to fetch Stripe checkout session",
          stripe_status: stripeSession.status,
          stripe: stripeSession.data,
        });
      }

      const paymentIntentId = (stripeSession.data as StripeSession).payment_intent;
      if (!paymentIntentId) {
        return json(500, { error: "Stripe session missing payment_intent" });
      }

      const refund = await stripeCreateRefund(stripeSecretKey, paymentIntentId);
      if (!refund.ok) {
        return json(500, {
          error: "Stripe refund failed",
          stripe_status: refund.status,
          stripe: refund.data,
        });
      }

      refunded = true;
    }

    const { error: bookingErr } = await sbAdmin
      .from("bookings")
      .update({
        status: "cancelled",
        payment_status: refunded ? "refunded" : booking.payment_status,
        cancelled_at: new Date().toISOString(),
        cancel_reason: body.reason ?? null,
      })
      .eq("id", body.booking_id);

    if (bookingErr) return json(500, { error: bookingErr.message });

    if (booking.slot_id) {
      const { error: slotErr } = await sbAdmin
        .from("availability_slots")
        .update({ is_bookable: true })
        .eq("id", booking.slot_id);

      if (slotErr) return json(500, { error: slotErr.message });
    }

    return json(200, {
      ok: true,
      booking_id: body.booking_id,
      refunded,
      refund_eligible: refundEligible,
      refund_cutoff_hours: CANCELLATION_REFUND_CUTOFF_HOURS,
    });
  } catch (e) {
    return json(500, { error: (e as Error).message });
  }
});
