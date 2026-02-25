// supabase/functions/stripe-webhook/index.ts
// Handles booking checkout completion.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function toHex(bytes: Uint8Array) {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const STRIPE_SIGNATURE_MAX_AGE_SECONDS = 300;

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i += 1) {
    out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return out === 0;
}

async function verifyStripeSignature(rawBody: string, signatureHeader: string, secret: string) {
  const parts = signatureHeader.split(",").map((p) => p.trim());
  const timestamp = parts.find((p) => p.startsWith("t="))?.slice(2);
  const candidates = parts.filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));

  if (!timestamp || candidates.length === 0) return false;

  const timestampSeconds = Number(timestamp);
  if (!Number.isFinite(timestampSeconds)) return false;

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - timestampSeconds) > STRIPE_SIGNATURE_MAX_AGE_SECONDS) {
    return false;
  }

  const signedPayload = `${timestamp}.${rawBody}`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const sigBuffer = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(signedPayload));
  const expected = toHex(new Uint8Array(sigBuffer));

  return candidates.some((candidate) => safeEqual(candidate, expected));
}

serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const traceId = crypto.randomUUID();

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const STRIPE_WEBHOOK_SIGNING_SECRET =
      Deno.env.get("STRIPE_WEBHOOK_SIGNING_SECRET") ?? Deno.env.get("STRIPE_WEBHOOK_SECRET");

    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      return json({ error: "Missing Supabase env vars", traceId }, 500);
    }
    if (!STRIPE_WEBHOOK_SIGNING_SECRET) {
      return json(
        { error: "Missing STRIPE_WEBHOOK_SIGNING_SECRET or STRIPE_WEBHOOK_SECRET", traceId },
        500,
      );
    }

    const signatureHeader = req.headers.get("stripe-signature") ?? "";
    if (!signatureHeader) {
      return json({ error: "Missing stripe-signature header", traceId }, 400);
    }

    const rawBody = await req.text();
    const signatureValid = await verifyStripeSignature(
      rawBody,
      signatureHeader,
      STRIPE_WEBHOOK_SIGNING_SECRET,
    );

    if (!signatureValid) {
      return json({ error: "Invalid stripe signature", traceId }, 400);
    }

    const event = JSON.parse(rawBody);
    const stripeEventId = event?.id as string | undefined;
    const stripeEventType = event?.type as string | undefined;

    if (!stripeEventId || !stripeEventType) {
      return json({ error: "Invalid Stripe event payload", traceId }, 400);
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false },
    });

    const { data: existingEvent, error: existingEventErr } = await supabase
      .from("stripe_webhook_events")
      .select("stripe_event_id")
      .eq("stripe_event_id", stripeEventId)
      .maybeSingle();

    if (existingEventErr) {
      return json({ error: "Failed to check webhook event idempotency", details: existingEventErr.message, traceId }, 500);
    }

    if (existingEvent) {
      return json({ ok: true, duplicate: true, event_id: stripeEventId });
    }

    let responsePayload: Record<string, unknown> = {
      ok: true,
      ignored: event.type,
      event_id: stripeEventId,
    };

    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      const metadata = session?.metadata ?? {};

      const bookingId = metadata.booking_id || session.client_reference_id;
      if (bookingId) {
        const { error } = await supabase
          .from("bookings")
          .update({
            payment_status: "paid",
            status: "confirmed",
            stripe_checkout_session_id: session?.id ?? null,
          })
          .eq("id", bookingId);

        if (error) {
          return json({ error: "DB update failed", details: error.message, traceId }, 500);
        }

        const slotId = metadata.slot_id;
        if (slotId) {
          const { error: slotErr } = await supabase
            .from("availability_slots")
            .update({ is_bookable: false })
            .eq("id", slotId);

          if (slotErr) {
            return json({ error: "Slot update failed", details: slotErr.message, traceId }, 500);
          }
        }

        responsePayload = { ok: true, type: "booking", bookingId, traceId, event_id: stripeEventId };
      } else {
        return json({ error: "Unhandled checkout completion metadata", traceId }, 400);
      }
    }

    const { error: eventLogErr } = await supabase
      .from("stripe_webhook_events")
      .insert({
        stripe_event_id: stripeEventId,
        event_type: stripeEventType,
      });

    if (eventLogErr?.code === "23505") {
      return json({ ok: true, duplicate: true, event_id: stripeEventId });
    }

    if (eventLogErr) {
      return json({ error: "Failed to log webhook event", details: eventLogErr.message, traceId }, 500);
    }

    return json(responsePayload);
  } catch (e) {
    return json({ error: "Unhandled exception", details: String(e), traceId }, 500);
  }
});
