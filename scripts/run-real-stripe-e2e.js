const fs = require("node:fs");
const path = require("node:path");
const { execSync } = require("node:child_process");
const { chromium } = require("playwright");

function loadEnvFile(filePath) {
  const result = {};
  if (!fs.existsSync(filePath)) return result;
  const raw = fs.readFileSync(filePath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    result[key] = value;
  }
  return result;
}

function parseProjectRef(supabaseUrl) {
  const match = supabaseUrl.match(/^https:\/\/([a-z0-9]+)\.supabase\.co$/i);
  return match ? match[1] : "";
}

function getServiceRoleKey(projectRef) {
  const command = `supabase projects api-keys --project-ref ${projectRef} --output json`;
  const output = execSync(command, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const keys = JSON.parse(output);
  const serviceRole = keys.find(
    (key) => key && key.name === "service_role" && key.type === "legacy" && key.api_key,
  );
  if (!serviceRole) throw new Error("Failed to resolve service_role key from Supabase CLI");
  return serviceRole.api_key;
}

async function parseJsonSafe(response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return { raw: text };
  }
}

async function httpJson(url, options = {}) {
  const response = await fetch(url, options);
  const body = await parseJsonSafe(response);
  return { ok: response.ok, status: response.status, body };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function wait(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function maskEmail(email) {
  const at = email.indexOf("@");
  if (at <= 1) return email;
  return `${email[0]}***${email.slice(at - 1)}`;
}

function chooseFarFutureSlot(slots) {
  const nowMs = Date.now();
  const candidates = slots
    .map((slot) => ({
      ...slot,
      startsInHours: (new Date(slot.start_time).getTime() - nowMs) / 3600000,
    }))
    .filter((slot) => slot.startsInHours >= 30)
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());

  return candidates[0] ?? null;
}

async function getWebhookEventIds(supabaseUrl, serviceHeaders) {
  const res = await httpJson(
    `${supabaseUrl}/rest/v1/stripe_webhook_events?select=stripe_event_id,event_type,processed_at&event_type=eq.checkout.session.completed&order=processed_at.desc&limit=200`,
    { headers: serviceHeaders },
  );

  if (!res.ok || !Array.isArray(res.body)) {
    throw new Error(`Failed to read stripe_webhook_events: ${JSON.stringify(res.body)}`);
  }

  return new Set(res.body.map((row) => row.stripe_event_id));
}

async function fillFirstVisible(page, selectors, value) {
  for (const selector of selectors) {
    const locator = page.locator(selector).first();
    if (await locator.count()) {
      await locator.fill(value);
      return true;
    }
  }
  return false;
}

async function fillCardViaFrames(page) {
  const directCardInput = page
    .locator("input[autocomplete='cc-number'], input[name='cardnumber'], input[placeholder*='1234']")
    .first();
  if (await directCardInput.count()) {
    await directCardInput.fill("4242424242424242");
    await page
      .locator("input[autocomplete='cc-exp'], input[name='exp-date'], input[placeholder*='MM']")
      .first()
      .fill("1234")
      .catch(() => null);
    await page
      .locator("input[autocomplete='cc-csc'], input[name='cvc'], input[placeholder*='CVC']")
      .first()
      .fill("123")
      .catch(() => null);
    await page
      .locator("input[autocomplete='postal-code'], input[name='postal']")
      .first()
      .fill("12345")
      .catch(() => null);
    return true;
  }

  for (const frame of page.frames()) {
    const url = frame.url().toLowerCase();
    if (!url.includes("js.stripe.com") && !url.includes("checkout.stripe.com")) continue;

    try {
      const cardField =
        frame.locator("input[name='cardnumber']").first();
      if (!(await cardField.count())) continue;

      await cardField.fill("4242424242424242");

      const expiryField = frame.locator("input[name='exp-date']").first();
      const cvcField = frame.locator("input[name='cvc']").first();
      const zipField = frame.locator("input[name='postal']").first();

      if (await expiryField.count()) await expiryField.fill("1234");
      if (await cvcField.count()) await cvcField.fill("123");
      if (await zipField.count()) await zipField.fill("12345");

      return true;
    } catch {
      // Keep trying other frames if this one is not interactive.
    }
  }

  return false;
}

async function collectCheckoutDebug(page) {
  const frameDebug = [];
  for (const frame of page.frames()) {
    const url = frame.url();
    const inputs = await frame
      .evaluate(() => {
        return Array.from(document.querySelectorAll("input")).map((el) => ({
          name: el.getAttribute("name"),
          id: el.getAttribute("id"),
          type: el.getAttribute("type"),
          placeholder: el.getAttribute("placeholder"),
          autocomplete: el.getAttribute("autocomplete"),
          ariaLabel: el.getAttribute("aria-label"),
        }));
      })
      .catch(() => []);

    frameDebug.push({
      frameUrl: url,
      inputCount: inputs.length,
      inputs,
    });
  }

  return frameDebug;
}

async function completeStripeCheckout(checkoutUrl, report) {
  const headless = process.env.STRIPE_CHECKOUT_HEADLESS === "1";
  const browser = await chromium.launch({ headless });
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(45000);

  try {
    await page.goto(checkoutUrl, { waitUntil: "domcontentloaded" });

    const expiredText = page.getByText(/expired|session has expired|cannot be found/i).first();
    if (await expiredText.isVisible().catch(() => false)) {
      throw new Error("Stripe Checkout session is already expired");
    }

    await wait(800);

    const filledEmail = await fillFirstVisible(
      page,
      [
        "input[type='email']",
        "input[name='email']",
        "input[autocomplete='email']",
      ],
      report.test_user.email,
    );

    if (!filledEmail) {
      report.notes.push("Checkout email field was not visible; session may have prefilled customer data.");
    }

    const cardMethodButton = page.locator("[data-testid='card-accordion-item-button']").first();
    if (await cardMethodButton.isVisible().catch(() => false)) {
      await cardMethodButton.click().catch(() => null);
    }

    const cardMethodRadio = page.locator("#payment-method-accordion-item-title-card").first();
    if (await cardMethodRadio.count()) {
      await cardMethodRadio.check({ force: true }).catch(async () => {
        await page.evaluate(() => {
          const el = document.getElementById("payment-method-accordion-item-title-card");
          if (el instanceof HTMLInputElement) {
            el.checked = true;
            el.dispatchEvent(new Event("input", { bubbles: true }));
            el.dispatchEvent(new Event("change", { bubbles: true }));
            el.click();
          }
        });
      });
    }

    await fillFirstVisible(
      page,
      [
        "input[type='tel']",
        "input[name='phoneNumber']",
        "input[autocomplete='tel']",
      ],
      "2015550123",
    );

    const filledName = await fillFirstVisible(
      page,
      [
        "input[autocomplete='cc-name']",
        "input[name='billingName']",
        "input[name='name']",
      ],
      "QA Test User",
    );

    if (!filledName) {
      report.notes.push("Cardholder name field was not required/visible.");
    }

    await page.waitForTimeout(2000);

    const cardFilled = await fillCardViaFrames(page);
    if (!cardFilled) {
      const frameDebug = await collectCheckoutDebug(page);
      const screenshotPath = path.join(process.cwd(), "qa-results", `checkout-debug-${Date.now()}.png`);
      await page.screenshot({ path: screenshotPath, fullPage: true }).catch(() => null);
      throw new Error(
        `Could not locate Stripe card input iframe/fields. Screenshot: ${screenshotPath}. Frame debug: ${JSON.stringify(frameDebug)}`,
      );
    }

    await fillFirstVisible(
      page,
      [
        "input[autocomplete='postal-code']",
        "input[name='postalCode']",
        "input[name='billingPostalCode']",
      ],
      "12345",
    );

    const submitCandidates = [
      "button[type='submit']",
      "button:has-text('Pay')",
      "button:has-text('Book')",
      "button:has-text('Subscribe')",
    ];

    let submitClicked = false;
    for (const selector of submitCandidates) {
      const button = page.locator(selector).first();
      if (await button.count()) {
        await button.click();
        submitClicked = true;
        break;
      }
    }

    if (!submitClicked) {
      throw new Error("Could not locate Stripe Checkout submit button.");
    }

    await page.waitForLoadState("networkidle", { timeout: 45000 }).catch(() => null);
    await wait(5000);

    const successUrl = page.url();
    report.artifacts.checkout_return_url = successUrl;

    const successIndicators = [
      /status=success/i.test(successUrl),
      /example\.com\/payment-return/i.test(successUrl),
      await page.getByText(/thanks|payment successful|completed/i).first().isVisible().catch(() => false),
    ];

    assert(
      successIndicators.some(Boolean),
      `Checkout did not reach a success state. Final URL: ${successUrl}`,
    );
  } finally {
    await context.close();
    await browser.close();
  }
}

async function pollBookingPaidState({ supabaseUrl, serviceHeaders, bookingId, timeoutMs }) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const res = await httpJson(
      `${supabaseUrl}/rest/v1/bookings?select=id,status,payment_status,stripe_checkout_session_id,slot_id&id=eq.${bookingId}`,
      { headers: serviceHeaders },
    );
    if (!res.ok || !Array.isArray(res.body) || !res.body[0]) {
      throw new Error(`Failed to read booking state during polling: ${JSON.stringify(res.body)}`);
    }

    const row = res.body[0];
    if (row.payment_status === "paid" && row.status === "confirmed") {
      return row;
    }

    await wait(2500);
  }

  throw new Error(`Timed out waiting for booking ${bookingId} to become paid/confirmed.`);
}

async function pollNewWebhookEvent({
  supabaseUrl,
  serviceHeaders,
  existingEventIds,
  timeoutMs,
}) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const latest = await getWebhookEventIds(supabaseUrl, serviceHeaders);
    for (const eventId of latest) {
      if (!existingEventIds.has(eventId)) return eventId;
    }
    await wait(2500);
  }
  return null;
}

async function main() {
  const repoRoot = process.cwd();
  const envFromFile = loadEnvFile(path.join(repoRoot, ".env"));

  const supabaseUrl =
    process.env.EXPO_PUBLIC_SUPABASE_URL ?? envFromFile.EXPO_PUBLIC_SUPABASE_URL ?? "";
  const anonKey =
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? envFromFile.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";

  assert(!!supabaseUrl, "Missing EXPO_PUBLIC_SUPABASE_URL");
  assert(!!anonKey, "Missing EXPO_PUBLIC_SUPABASE_ANON_KEY");

  const projectRef = parseProjectRef(supabaseUrl);
  assert(!!projectRef, `Could not parse project ref from URL: ${supabaseUrl}`);

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? getServiceRoleKey(projectRef);

  const report = {
    run_at: new Date().toISOString(),
    environment: {
      supabase_url: supabaseUrl,
      project_ref: projectRef,
    },
    test_user: {
      email: "",
      user_id: "",
    },
    validations: {
      case_2_real_checkout_webhook: { status: "FAIL", details: "" },
      case_3_paid_24h_plus_refund: { status: "FAIL", details: "" },
    },
    artifacts: {
      booking_id: null,
      product_id: null,
      slot_id: null,
      slot_start_time: null,
      checkout_session_id: null,
      checkout_url: null,
      checkout_return_url: null,
      webhook_event_id: null,
      cancel_response: null,
    },
    notes: [],
  };

  const serviceHeaders = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };

  const userEmail = `realstripe${Date.now()}@testmail.com`;
  const userPassword = `Qa-${Date.now()}-Pass!`;
  report.test_user.email = userEmail;

  const createUser = await httpJson(`${supabaseUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders,
    body: JSON.stringify({
      email: userEmail,
      password: userPassword,
      email_confirm: true,
    }),
  });
  assert(!!createUser.ok && !!createUser.body?.id, `Failed to create test user: ${JSON.stringify(createUser.body)}`);
  report.test_user.user_id = createUser.body.id;

  const signIn = await httpJson(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email: userEmail, password: userPassword }),
  });
  assert(!!signIn.ok && !!signIn.body?.access_token, `Failed to sign in test user: ${JSON.stringify(signIn.body)}`);
  const accessToken = signIn.body.access_token;

  const userHeaders = {
    apikey: anonKey,
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
  };

  const productResp = await httpJson(
    `${supabaseUrl}/rest/v1/lesson_products?select=id,title,price_cents,active,product_kind&active=eq.true&product_kind=eq.single&order=price_cents.asc&limit=1`,
    { headers: serviceHeaders },
  );
  assert(
    !!productResp.ok && Array.isArray(productResp.body) && productResp.body.length > 0,
    `No active single lesson product found: ${JSON.stringify(productResp.body)}`,
  );
  const product = productResp.body[0];
  report.artifacts.product_id = product.id;

  const nowIso = new Date().toISOString();
  const slotResp = await httpJson(
    `${supabaseUrl}/rest/v1/availability_slots?select=id,start_time,end_time,is_bookable&is_bookable=eq.true&start_time=gt.${encodeURIComponent(nowIso)}&order=start_time.asc&limit=500`,
    { headers: serviceHeaders },
  );
  assert(
    !!slotResp.ok && Array.isArray(slotResp.body) && slotResp.body.length > 0,
    `No future bookable slots found: ${JSON.stringify(slotResp.body)}`,
  );
  const slot = chooseFarFutureSlot(slotResp.body);
  assert(!!slot, "No slot >=30h in the future was available for real refund-eligible validation.");
  report.artifacts.slot_id = slot.id;
  report.artifacts.slot_start_time = slot.start_time;

  const createBooking = await httpJson(`${supabaseUrl}/rest/v1/rpc/create_pending_booking`, {
    method: "POST",
    headers: userHeaders,
    body: JSON.stringify({
      p_slot_id: slot.id,
      p_product_id: product.id,
      p_user_id: createUser.body.id,
    }),
  });
  assert(
    !!createBooking.ok && !!createBooking.body?.ok && !!createBooking.body?.booking_id,
    `Failed to create pending booking: ${JSON.stringify(createBooking.body)}`,
  );

  const bookingId = createBooking.body.booking_id;
  report.artifacts.booking_id = bookingId;

  const existingEventIds = await getWebhookEventIds(supabaseUrl, serviceHeaders);

  const checkout = await httpJson(`${supabaseUrl}/functions/v1/create-checkout-session`, {
    method: "POST",
    headers: userHeaders,
    body: JSON.stringify({
      booking_id: bookingId,
      return_url: "https://example.com/payment-return",
    }),
  });
  assert(
    !!checkout.ok && !!checkout.body?.url && !!checkout.body?.session_id,
    `Failed to create checkout session: ${JSON.stringify(checkout.body)}`,
  );

  report.artifacts.checkout_session_id = checkout.body.session_id;
  report.artifacts.checkout_url = checkout.body.url;

  const checkoutMode = process.env.STRIPE_CHECKOUT_HEADLESS === "1" ? "headless" : "headed";
  console.log(`Starting live checkout in ${checkoutMode} browser for ${maskEmail(userEmail)} ...`);
  await completeStripeCheckout(checkout.body.url, report);
  console.log("Checkout form submitted. Polling webhook + booking status ...");

  const paidBooking = await pollBookingPaidState({
    supabaseUrl,
    serviceHeaders,
    bookingId,
    timeoutMs: 120000,
  });

  const webhookEventId = await pollNewWebhookEvent({
    supabaseUrl,
    serviceHeaders,
    existingEventIds,
    timeoutMs: 90000,
  });

  assert(!!webhookEventId, "No new checkout.session.completed event observed in stripe_webhook_events.");
  report.artifacts.webhook_event_id = webhookEventId;

  assert(
    paidBooking.payment_status === "paid" && paidBooking.status === "confirmed",
    `Booking did not become paid/confirmed: ${JSON.stringify(paidBooking)}`,
  );

  const lessonsView = await httpJson(
    `${supabaseUrl}/rest/v1/bookings?select=id,payment_status,status,user_id&user_id=eq.${createUser.body.id}&payment_status=eq.paid&status=neq.cancelled`,
    { headers: serviceHeaders },
  );
  assert(
    !!lessonsView.ok && Array.isArray(lessonsView.body) && lessonsView.body.some((row) => row.id === bookingId),
    "Paid booking is missing from paid lessons query after checkout/webhook.",
  );

  report.validations.case_2_real_checkout_webhook.status = "PASS";
  report.validations.case_2_real_checkout_webhook.details =
    "Real Stripe Checkout completed in test mode, webhook logged, booking marked paid/confirmed, and lesson appears in paid lessons query.";

  const cancel = await httpJson(`${supabaseUrl}/functions/v1/cancel-booking`, {
    method: "POST",
    headers: userHeaders,
    body: JSON.stringify({
      booking_id: bookingId,
      user_id: createUser.body.id,
      reason: "qa_case_3_real_paid_24h_plus",
    }),
  });
  report.artifacts.cancel_response = cancel.body ?? null;

  assert(!!cancel.ok && !!cancel.body?.ok, `Cancel function failed: ${JSON.stringify(cancel.body)}`);
  assert(cancel.body.refund_eligible === true, `Expected refund_eligible=true: ${JSON.stringify(cancel.body)}`);
  assert(cancel.body.refunded === true, `Expected refunded=true for 24h+ paid cancellation: ${JSON.stringify(cancel.body)}`);

  const bookingAfterCancel = await httpJson(
    `${supabaseUrl}/rest/v1/bookings?select=id,status,payment_status,cancelled_at,slot_id&id=eq.${bookingId}`,
    { headers: serviceHeaders },
  );
  assert(
    !!bookingAfterCancel.ok && Array.isArray(bookingAfterCancel.body) && !!bookingAfterCancel.body[0],
    `Failed to read booking after cancellation: ${JSON.stringify(bookingAfterCancel.body)}`,
  );
  const cancelledRow = bookingAfterCancel.body[0];
  assert(
    cancelledRow.status === "cancelled" && cancelledRow.payment_status === "refunded",
    `Booking was not cancelled/refunded in DB: ${JSON.stringify(cancelledRow)}`,
  );

  const slotAfterCancel = await httpJson(
    `${supabaseUrl}/rest/v1/availability_slots?select=id,is_bookable&id=eq.${slot.id}`,
    { headers: serviceHeaders },
  );
  assert(
    !!slotAfterCancel.ok && Array.isArray(slotAfterCancel.body) && !!slotAfterCancel.body[0],
    `Failed to read slot after cancellation: ${JSON.stringify(slotAfterCancel.body)}`,
  );
  assert(
    slotAfterCancel.body[0].is_bookable === true,
    `Expected slot to reopen after cancellation: ${JSON.stringify(slotAfterCancel.body[0])}`,
  );

  report.validations.case_3_paid_24h_plus_refund.status = "PASS";
  report.validations.case_3_paid_24h_plus_refund.details =
    "Real paid booking >24h before start was cancelled; refund executed via Stripe, booking became cancelled/refunded, and slot reopened.";

  const runId = report.run_at.replace(/[:.]/g, "-");
  const resultsDir = path.join(repoRoot, "qa-results");
  if (!fs.existsSync(resultsDir)) fs.mkdirSync(resultsDir, { recursive: true });
  const outPath = path.join(resultsDir, `real-stripe-e2e-${runId}.json`);
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  console.log(`Live Stripe QA report written: ${outPath}`);
  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
  console.error(error?.stack ?? error?.message ?? String(error));
  process.exit(1);
});
