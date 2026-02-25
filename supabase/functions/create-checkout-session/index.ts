// supabase/functions/create-checkout-session/index.ts
// Reuse existing Stripe Checkout session URL if unpaid; renew if expired.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

type ReqBody = {
  booking_id: string;
  return_url?: string;
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
    },
  });
}

function getCheckoutRedirectUrls(returnUrl?: string, bookingId?: string) {
  const fallback = "baseballlessonsapp://payment-return";
  const base = returnUrl?.trim() ? returnUrl.trim() : fallback;

  const success = new URL(base);
  success.searchParams.set("status", "success");
  if (bookingId) success.searchParams.set("booking_id", bookingId);

  const cancel = new URL(base);
  cancel.searchParams.set("status", "cancelled");
  if (bookingId) cancel.searchParams.set("booking_id", bookingId);

  return { successUrl: success.toString(), cancelUrl: cancel.toString() };
}

async function stripeGetSession(stripeSecretKey: string, sessionId: string) {
  const res = await fetch(`https://api.stripe.com/v1/checkout/sessions/${sessionId}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${stripeSecretKey}` },
  });

  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }

  return { ok: res.ok, status: res.status, data };
}

async function stripeCreateSession(stripeSecretKey: string, params: URLSearchParams) {
  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${stripeSecretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
  });

  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }

  return { ok: res.ok, status: res.status, data };
}

serve(async (req) => {
  if (req.method === "OPTIONS") return json({ ok: true }, 200);
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const traceId = crypto.randomUUID();

  try {
    const STRIPE_SECRET_KEY = Deno.env.get("STRIPE_SECRET_KEY");
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!STRIPE_SECRET_KEY) return json({ error: "Missing STRIPE_SECRET_KEY", traceId }, 500);
    if (!SUPABASE_URL) return json({ error: "Missing SUPABASE_URL", traceId }, 500);
    if (!SUPABASE_SERVICE_ROLE_KEY) return json({ error: "Missing SUPABASE_SERVICE_ROLE_KEY", traceId }, 500);

    const authHeader = req.headers.get("authorization") ?? "";
    const token = authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.split(" ")[1]
      : null;
    if (!token) return json({ error: "Missing Authorization token", traceId }, 401);

    const body = (await req.json()) as ReqBody;
    if (!body?.booking_id) return json({ error: "Missing booking_id", traceId }, 400);

    const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false },
    });

    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
    if (userErr || !userData?.user) return json({ error: "Invalid user session", traceId }, 401);
    const user = userData.user;

    const { data: booking, error: bookingErr } = await supabaseAdmin
      .from("bookings")
      .select("id, user_id, status, payment_status, product_id, slot_id, stripe_checkout_session_id")
      .eq("id", body.booking_id)
      .single();

    if (bookingErr || !booking) {
      return json({ error: "Booking not found", details: bookingErr?.message ?? null, traceId }, 404);
    }

    if (booking.user_id !== user.id) return json({ error: "Not allowed for this booking", traceId }, 403);

    if (booking.payment_status === "paid") {
      return json({ error: "Booking already paid", traceId }, 400);
    }

    if (booking.status === "cancelled") {
      return json({ error: "Cannot pay for a cancelled booking", traceId }, 400);
    }

    if (!booking.product_id) return json({ error: "Booking missing product_id", traceId }, 500);

    if (booking.stripe_checkout_session_id) {
      const existingId = booking.stripe_checkout_session_id;
      const got = await stripeGetSession(STRIPE_SECRET_KEY, existingId);

      if (got.ok) {
        const session = got.data;
        const url = session?.url;
        const expiresAt = session?.expires_at;
        const status = session?.status;

        if (status === "complete") {
          return json(
            { error: "Payment appears completed. Please refresh your bookings.", traceId },
            400,
          );
        }

        const nowMs = Date.now();
        const expMs = typeof expiresAt === "number" ? expiresAt * 1000 : null;

        if (url && (!expMs || expMs > nowMs + 60_000)) {
          return json({ url, reused: true, session_id: existingId, traceId }, 200);
        }
      }
    }

    const { data: product, error: productErr } = await supabaseAdmin
      .from("lesson_products")
      .select("id, title, price_cents")
      .eq("id", booking.product_id)
      .single();

    if (productErr || !product) {
      return json({ error: "Lesson product not found", details: productErr?.message ?? null, traceId }, 404);
    }

    const amountCents = Number(product.price_cents);
    if (!Number.isFinite(amountCents) || amountCents <= 0) {
      return json({ error: "Invalid price_cents on lesson_products", price_cents: product.price_cents, traceId }, 500);
    }

    const { successUrl, cancelUrl } = getCheckoutRedirectUrls(body.return_url, booking.id);

    const params = new URLSearchParams();
    params.set("mode", "payment");
    params.set("success_url", successUrl);
    params.set("cancel_url", cancelUrl);

    params.set("line_items[0][quantity]", "1");
    params.set("line_items[0][price_data][currency]", "usd");
    params.set("line_items[0][price_data][unit_amount]", String(amountCents));
    params.set("line_items[0][price_data][product_data][name]", product.title ?? "Lesson");

    params.set("metadata[booking_id]", booking.id);
    params.set("metadata[product_id]", String(product.id));
    params.set("metadata[user_id]", user.id);
    if (booking.slot_id) params.set("metadata[slot_id]", String(booking.slot_id));
    params.set("client_reference_id", booking.id);

    const created = await stripeCreateSession(STRIPE_SECRET_KEY, params);

    if (!created.ok) {
      return json({ error: "Stripe error", status: created.status, stripe: created.data, traceId }, 500);
    }

    const sessionId = created.data?.id;
    const sessionUrl = created.data?.url;

    if (!sessionId || !sessionUrl) {
      return json({ error: "Stripe session missing id/url", stripe: created.data, traceId }, 500);
    }

    const { error: updateErr } = await supabaseAdmin
      .from("bookings")
      .update({
        stripe_checkout_session_id: sessionId,
        payment_status: "unpaid",
      })
      .eq("id", booking.id);

    if (updateErr) {
      return json({ error: "DB update failed", details: updateErr.message, traceId }, 500);
    }

    return json({ url: sessionUrl, reused: false, session_id: sessionId, traceId }, 200);
  } catch (e) {
    return json({ error: "Unhandled exception", details: String(e), traceId }, 500);
  }
});

