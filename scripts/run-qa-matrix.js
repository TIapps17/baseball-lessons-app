const fs = require("node:fs");
const path = require("node:path");
const { execSync } = require("node:child_process");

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

function pickSlots(slots) {
  const nowMs = Date.now();
  const withHours = slots
    .map((slot) => ({
      ...slot,
      hoursUntilStart: (new Date(slot.start_time).getTime() - nowMs) / 3600000,
    }))
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());

  const farFuture = withHours.filter((slot) => slot.hoursUntilStart > 24);
  const within24h = withHours.find((slot) => slot.hoursUntilStart > 0 && slot.hoursUntilStart < 24) ?? null;

  return {
    farSlotA: farFuture[0] ?? null,
    farSlotB: farFuture[1] ?? null,
    within24hSlot: within24h,
  };
}

async function main() {
  const repoRoot = process.cwd();
  const envFromFile = loadEnvFile(path.join(repoRoot, ".env"));

  const supabaseUrl =
    process.env.EXPO_PUBLIC_SUPABASE_URL ?? envFromFile.EXPO_PUBLIC_SUPABASE_URL ?? "";
  const anonKey =
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? envFromFile.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";

  if (!supabaseUrl) throw new Error("Missing EXPO_PUBLIC_SUPABASE_URL");
  if (!anonKey) throw new Error("Missing EXPO_PUBLIC_SUPABASE_ANON_KEY");

  const projectRef = parseProjectRef(supabaseUrl);
  if (!projectRef) throw new Error(`Could not parse project ref from URL: ${supabaseUrl}`);

  const serviceRoleKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? getServiceRoleKey(projectRef);

  const runAtIso = new Date().toISOString();
  const runId = runAtIso.replace(/[:.]/g, "-");

  const report = {
    run_at: runAtIso,
    environment: {
      supabase_url: supabaseUrl,
      project_ref: projectRef,
    },
    test_user: {
      email: "",
      user_id: "",
    },
    cases: {
      case_1_create_pending_booking: { status: "FAIL", details: "" },
      case_2_pay_pending_booking: { status: "FAIL", details: "" },
      case_3_cancel_paid_lesson: { status: "FAIL", details: "" },
      case_4_cancel_unpaid_booking: { status: "FAIL", details: "" },
      case_5_reschedule_slot_swap: { status: "FAIL", details: "" },
      case_6_after_start_lockout: { status: "FAIL", details: "" },
    },
    artifacts: {
      case_1_booking_id: null,
      case_2_booking_id: null,
      case_3_booking_id: null,
      case_6_booking_id: null,
      far_slot_a: null,
      far_slot_b: null,
      within_24h_slot: null,
      past_slot: null,
    },
    notes: [],
  };

  const serviceHeaders = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };

  const userEmail = `qa${Date.now()}@testmail.com`;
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

  if (!createUser.ok || !createUser.body?.id) {
    throw new Error(`Failed to create confirmed QA user: ${JSON.stringify(createUser.body)}`);
  }

  const userId = createUser.body.id;
  report.test_user.user_id = userId;

  const anonHeaders = {
    apikey: anonKey,
    "Content-Type": "application/json",
  };

  const signIn = await httpJson(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: anonHeaders,
    body: JSON.stringify({ email: userEmail, password: userPassword }),
  });

  if (!signIn.ok || !signIn.body?.access_token) {
    throw new Error(`Failed sign-in for QA user: ${JSON.stringify(signIn.body)}`);
  }

  const accessToken = signIn.body.access_token;
  const userHeaders = {
    apikey: anonKey,
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
  };

  const productResp = await httpJson(
    `${supabaseUrl}/rest/v1/lesson_products?select=id,title,price_cents,active,product_kind&active=eq.true&product_kind=eq.single&order=price_cents.asc&limit=10`,
    { headers: serviceHeaders },
  );
  if (!productResp.ok || !Array.isArray(productResp.body) || productResp.body.length === 0) {
    throw new Error(`No active single lesson products found: ${JSON.stringify(productResp.body)}`);
  }
  const lessonProduct = productResp.body[0];

  const nowIso = new Date().toISOString();
  const futureSlotsResp = await httpJson(
    `${supabaseUrl}/rest/v1/availability_slots?select=id,start_time,end_time,is_bookable&is_bookable=eq.true&start_time=gt.${encodeURIComponent(nowIso)}&order=start_time.asc&limit=500`,
    { headers: serviceHeaders },
  );
  if (!futureSlotsResp.ok || !Array.isArray(futureSlotsResp.body) || futureSlotsResp.body.length < 1) {
    throw new Error(`No future bookable slots available: ${JSON.stringify(futureSlotsResp.body)}`);
  }

  const slotPicks = pickSlots(futureSlotsResp.body);
  report.artifacts.far_slot_a = slotPicks.farSlotA?.id ?? null;
  report.artifacts.far_slot_b = slotPicks.farSlotB?.id ?? null;
  report.artifacts.within_24h_slot = slotPicks.within24hSlot?.id ?? null;

  if (!slotPicks.farSlotA) {
    throw new Error("Need at least one bookable slot >24h in the future for QA flow.");
  }

  const case1Create = await httpJson(`${supabaseUrl}/rest/v1/rpc/create_pending_booking`, {
    method: "POST",
    headers: userHeaders,
    body: JSON.stringify({
      p_slot_id: slotPicks.farSlotA.id,
      p_product_id: lessonProduct.id,
      p_user_id: userId,
    }),
  });

  if (!case1Create.ok || !case1Create.body?.ok || !case1Create.body?.booking_id) {
    throw new Error(`Case 1 create failed: ${JSON.stringify(case1Create.body)}`);
  }
  const case1BookingId = case1Create.body.booking_id;
  report.artifacts.case_1_booking_id = case1BookingId;

  const case1BookingRead = await httpJson(
    `${supabaseUrl}/rest/v1/bookings?select=id,status,payment_status,slot_id,user_id&id=eq.${case1BookingId}`,
    { headers: serviceHeaders },
  );
  const case1Row = Array.isArray(case1BookingRead.body) ? case1BookingRead.body[0] : null;
  const pendingStatuses = new Set(["pending", "pending_payment"]);
  if (
    !case1Row
    || !pendingStatuses.has(case1Row.status)
    || case1Row.payment_status !== "unpaid"
  ) {
    throw new Error(`Case 1 verification failed: ${JSON.stringify(case1BookingRead.body)}`);
  }
  report.cases.case_1_create_pending_booking.status = "PASS";
  report.cases.case_1_create_pending_booking.details =
    "Pending booking created via RPC and persisted as status=pending, payment_status=unpaid.";

  const case4Cancel = await httpJson(`${supabaseUrl}/functions/v1/cancel-booking`, {
    method: "POST",
    headers: userHeaders,
    body: JSON.stringify({
      booking_id: case1BookingId,
      user_id: userId,
      reason: "qa_case_4",
    }),
  });

  if (!case4Cancel.ok || !case4Cancel.body?.ok) {
    throw new Error(`Case 4 cancel failed: ${JSON.stringify(case4Cancel.body)}`);
  }

  const case4BookingRead = await httpJson(
    `${supabaseUrl}/rest/v1/bookings?select=id,status,payment_status&id=eq.${case1BookingId}`,
    { headers: serviceHeaders },
  );
  const case4SlotRead = await httpJson(
    `${supabaseUrl}/rest/v1/availability_slots?select=id,is_bookable&id=eq.${slotPicks.farSlotA.id}`,
    { headers: serviceHeaders },
  );
  const case4Booking = Array.isArray(case4BookingRead.body) ? case4BookingRead.body[0] : null;
  const case4Slot = Array.isArray(case4SlotRead.body) ? case4SlotRead.body[0] : null;
  if (!case4Booking || case4Booking.status !== "cancelled" || case4Slot?.is_bookable !== true) {
    throw new Error(
      `Case 4 verification failed booking=${JSON.stringify(case4BookingRead.body)} slot=${JSON.stringify(case4SlotRead.body)}`,
    );
  }
  report.cases.case_4_cancel_unpaid_booking.status = "PASS";
  report.cases.case_4_cancel_unpaid_booking.details =
    "Unpaid booking cancelled through edge function and original slot reopened.";

  const case2Setup = await httpJson(`${supabaseUrl}/rest/v1/rpc/create_pending_booking`, {
    method: "POST",
    headers: userHeaders,
    body: JSON.stringify({
      p_slot_id: slotPicks.farSlotA.id,
      p_product_id: lessonProduct.id,
      p_user_id: userId,
    }),
  });
  if (!case2Setup.ok || !case2Setup.body?.ok || !case2Setup.body?.booking_id) {
    throw new Error(`Case 2 setup failed: ${JSON.stringify(case2Setup.body)}`);
  }
  const case2BookingId = case2Setup.body.booking_id;
  report.artifacts.case_2_booking_id = case2BookingId;

  const case2SimulatePaid = await httpJson(
    `${supabaseUrl}/rest/v1/bookings?id=eq.${case2BookingId}`,
    {
      method: "PATCH",
      headers: {
        ...serviceHeaders,
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        payment_status: "paid",
        status: "confirmed",
        stripe_checkout_session_id: "qa_simulated_paid_checkout_session",
      }),
    },
  );
  if (!case2SimulatePaid.ok || !Array.isArray(case2SimulatePaid.body) || case2SimulatePaid.body.length !== 1) {
    throw new Error(`Case 2 paid simulation failed: ${JSON.stringify(case2SimulatePaid.body)}`);
  }

  const lessonsView = await httpJson(
    `${supabaseUrl}/rest/v1/bookings?select=id,payment_status,status,user_id&user_id=eq.${userId}&payment_status=eq.paid&status=neq.cancelled`,
    { headers: serviceHeaders },
  );
  const lessonsRows = Array.isArray(lessonsView.body) ? lessonsView.body : [];
  const case2FoundInLessons = lessonsRows.some((row) => row.id === case2BookingId);
  if (!case2FoundInLessons) {
    throw new Error(`Case 2 verification failed: paid booking missing from lessons view.`);
  }
  report.cases.case_2_pay_pending_booking.status = "PASS";
  report.cases.case_2_pay_pending_booking.details =
    "Paid transition simulated (webhook-equivalent DB update) and booking appears in paid lessons query.";
  report.notes.push(
    "Case 2 used DB-level paid simulation instead of live Stripe Checkout + webhook signature flow.",
  );

  if (slotPicks.farSlotB) {
    const case5Reschedule = await httpJson(`${supabaseUrl}/functions/v1/reschedule-booking`, {
      method: "POST",
      headers: userHeaders,
      body: JSON.stringify({
        booking_id: case2BookingId,
        user_id: userId,
        new_slot_id: slotPicks.farSlotB.id,
      }),
    });

    if (!case5Reschedule.ok || !case5Reschedule.body?.ok) {
      throw new Error(`Case 5 reschedule failed: ${JSON.stringify(case5Reschedule.body)}`);
    }

    const case5BookingWithLifecycle = await httpJson(
      `${supabaseUrl}/rest/v1/bookings?select=id,slot_id,rescheduled_from_slot_id,rescheduled_at&id=eq.${case2BookingId}`,
      { headers: serviceHeaders },
    );
    const case5OldSlot = await httpJson(
      `${supabaseUrl}/rest/v1/availability_slots?select=id,is_bookable&id=eq.${slotPicks.farSlotA.id}`,
      { headers: serviceHeaders },
    );
    const case5NewSlot = await httpJson(
      `${supabaseUrl}/rest/v1/availability_slots?select=id,is_bookable&id=eq.${slotPicks.farSlotB.id}`,
      { headers: serviceHeaders },
    );

    let case5BookingRow = null;
    let lifecycleColumnsAvailable = false;

    if (case5BookingWithLifecycle.ok && Array.isArray(case5BookingWithLifecycle.body)) {
      case5BookingRow = case5BookingWithLifecycle.body[0] ?? null;
      lifecycleColumnsAvailable = true;
    } else {
      const lifecycleLookupError = String(
        case5BookingWithLifecycle.body?.message
          ?? case5BookingWithLifecycle.body?.error
          ?? "",
      ).toLowerCase();
      const missingLifecycleColumn =
        lifecycleLookupError.includes("rescheduled_from_slot_id")
        || lifecycleLookupError.includes("rescheduled_at");

      if (!missingLifecycleColumn) {
        throw new Error(
          `Case 5 booking lookup failed: ${JSON.stringify(case5BookingWithLifecycle.body)}`,
        );
      }

      const case5BookingFallback = await httpJson(
        `${supabaseUrl}/rest/v1/bookings?select=id,slot_id&id=eq.${case2BookingId}`,
        { headers: serviceHeaders },
      );

      if (!case5BookingFallback.ok || !Array.isArray(case5BookingFallback.body)) {
        throw new Error(`Case 5 fallback booking lookup failed: ${JSON.stringify(case5BookingFallback.body)}`);
      }

      case5BookingRow = case5BookingFallback.body[0] ?? null;
    }

    const case5OldSlotRow = Array.isArray(case5OldSlot.body) ? case5OldSlot.body[0] : null;
    const case5NewSlotRow = Array.isArray(case5NewSlot.body) ? case5NewSlot.body[0] : null;

    if (
      !case5BookingRow
      || case5BookingRow.slot_id !== slotPicks.farSlotB.id
      || case5OldSlotRow?.is_bookable !== true
      || case5NewSlotRow?.is_bookable !== false
    ) {
      throw new Error(
        `Case 5 verification failed booking=${JSON.stringify(case5BookingWithLifecycle.body)} oldSlot=${JSON.stringify(case5OldSlot.body)} newSlot=${JSON.stringify(case5NewSlot.body)}`,
      );
    }

    if (lifecycleColumnsAvailable) {
      const validRescheduledAt = Number.isFinite(new Date(case5BookingRow.rescheduled_at ?? "").getTime());
      if (
        case5BookingRow.rescheduled_from_slot_id !== slotPicks.farSlotA.id
        || !validRescheduledAt
      ) {
        throw new Error(
          `Case 5 lifecycle verification failed: ${JSON.stringify(case5BookingWithLifecycle.body)}`,
        );
      }
    }

    report.cases.case_5_reschedule_slot_swap.status = "PASS";
    report.cases.case_5_reschedule_slot_swap.details =
      lifecycleColumnsAvailable
        ? "Reschedule edge function moved booking, swapped slot availability, and wrote lifecycle metadata."
        : "Reschedule edge function moved booking and swapped slot availability correctly.";
    if (!lifecycleColumnsAvailable) {
      report.notes.push(
        "Case 5 verified slot swap only; lifecycle fields could not be asserted because remote schema is missing rescheduled_from_slot_id/rescheduled_at.",
      );
    }
  } else {
    report.cases.case_5_reschedule_slot_swap.status = "BLOCKED";
    report.cases.case_5_reschedule_slot_swap.details =
      "Need two bookable slots >24h in the future; only one was available.";
  }

  if (slotPicks.within24hSlot) {
    const case3Setup = await httpJson(`${supabaseUrl}/rest/v1/rpc/create_pending_booking`, {
      method: "POST",
      headers: userHeaders,
      body: JSON.stringify({
        p_slot_id: slotPicks.within24hSlot.id,
        p_product_id: lessonProduct.id,
        p_user_id: userId,
      }),
    });

    if (!case3Setup.ok || !case3Setup.body?.ok || !case3Setup.body?.booking_id) {
      throw new Error(`Case 3 setup failed: ${JSON.stringify(case3Setup.body)}`);
    }
    const case3BookingId = case3Setup.body.booking_id;
    report.artifacts.case_3_booking_id = case3BookingId;

    const case3MakePaid = await httpJson(
      `${supabaseUrl}/rest/v1/bookings?id=eq.${case3BookingId}`,
      {
        method: "PATCH",
        headers: serviceHeaders,
        body: JSON.stringify({
          payment_status: "paid",
          status: "confirmed",
        }),
      },
    );
    if (!case3MakePaid.ok) {
      throw new Error(`Case 3 paid setup failed: ${JSON.stringify(case3MakePaid.body)}`);
    }

    const case3Cancel = await httpJson(`${supabaseUrl}/functions/v1/cancel-booking`, {
      method: "POST",
      headers: userHeaders,
      body: JSON.stringify({
        booking_id: case3BookingId,
        user_id: userId,
        reason: "qa_case_3_inside_24h",
      }),
    });

    if (!case3Cancel.ok || !case3Cancel.body?.ok) {
      throw new Error(`Case 3 cancel failed: ${JSON.stringify(case3Cancel.body)}`);
    }
    if (case3Cancel.body.refunded !== false) {
      throw new Error(`Case 3 expected non-refundable path, got: ${JSON.stringify(case3Cancel.body)}`);
    }

    report.cases.case_3_cancel_paid_lesson.status = "PARTIAL";
    report.cases.case_3_cancel_paid_lesson.details =
      "Validated paid cancellation inside 24h (non-refundable). 24h+ refund path still requires real Stripe-paid checkout session fixture.";
  } else {
    report.cases.case_3_cancel_paid_lesson.status = "BLOCKED";
    report.cases.case_3_cancel_paid_lesson.details =
      "No bookable slots inside 24h were available to validate non-refundable cancellation path.";
  }

  const pastSlotsResp = await httpJson(
    `${supabaseUrl}/rest/v1/availability_slots?select=id,start_time,is_bookable&start_time=lt.${encodeURIComponent(nowIso)}&is_bookable=eq.true&order=start_time.desc&limit=20`,
    { headers: serviceHeaders },
  );

  if (pastSlotsResp.ok && Array.isArray(pastSlotsResp.body) && pastSlotsResp.body.length > 0) {
    const pastSlot = pastSlotsResp.body[0];
    report.artifacts.past_slot = pastSlot.id;

    const case6Insert = await httpJson(`${supabaseUrl}/rest/v1/bookings`, {
      method: "POST",
      headers: {
        ...serviceHeaders,
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        user_id: userId,
        slot_id: pastSlot.id,
        product_id: lessonProduct.id,
        status: "confirmed",
        payment_status: "paid",
      }),
    });

    if (!case6Insert.ok || !Array.isArray(case6Insert.body) || case6Insert.body.length !== 1) {
      throw new Error(`Case 6 setup insert failed: ${JSON.stringify(case6Insert.body)}`);
    }

    const case6BookingId = case6Insert.body[0].id;
    report.artifacts.case_6_booking_id = case6BookingId;

    const case6Cancel = await httpJson(`${supabaseUrl}/functions/v1/cancel-booking`, {
      method: "POST",
      headers: userHeaders,
      body: JSON.stringify({
        booking_id: case6BookingId,
        user_id: userId,
        reason: "qa_case_6_started",
      }),
    });

    const case6TargetSlot = slotPicks.farSlotA?.id ?? slotPicks.farSlotB?.id;
    const case6Reschedule = case6TargetSlot
      ? await httpJson(`${supabaseUrl}/functions/v1/reschedule-booking`, {
        method: "POST",
        headers: userHeaders,
        body: JSON.stringify({
          booking_id: case6BookingId,
          user_id: userId,
          new_slot_id: case6TargetSlot,
        }),
      })
      : null;

    const cancelBlocked =
      !case6Cancel.ok
      && String(case6Cancel.body?.error ?? "").toLowerCase().includes("already started");
    const rescheduleBlocked =
      case6Reschedule
      && !case6Reschedule.ok
      && String(case6Reschedule.body?.error ?? "").toLowerCase().includes("already started");

    if (cancelBlocked && rescheduleBlocked) {
      report.cases.case_6_after_start_lockout.status = "PASS";
      report.cases.case_6_after_start_lockout.details =
        "Both cancel and reschedule are blocked for already-started lessons.";
    } else {
      report.cases.case_6_after_start_lockout.status = "FAIL";
      report.cases.case_6_after_start_lockout.details =
        `Unexpected responses cancel=${JSON.stringify(case6Cancel.body)} reschedule=${JSON.stringify(case6Reschedule?.body ?? null)}`;
    }

    await httpJson(`${supabaseUrl}/rest/v1/bookings?id=eq.${case6BookingId}`, {
      method: "PATCH",
      headers: serviceHeaders,
      body: JSON.stringify({ status: "cancelled", cancelled_at: new Date().toISOString() }),
    });
  } else {
    report.cases.case_6_after_start_lockout.status = "BLOCKED";
    report.cases.case_6_after_start_lockout.details =
      "No past bookable slots available to create started-lesson fixture.";
  }

  if (report.artifacts.case_2_booking_id) {
    await httpJson(
      `${supabaseUrl}/rest/v1/bookings?id=eq.${report.artifacts.case_2_booking_id}`,
      {
        method: "PATCH",
        headers: serviceHeaders,
        body: JSON.stringify({ status: "cancelled", cancelled_at: new Date().toISOString() }),
      },
    );
  }

  const resultsDir = path.join(repoRoot, "qa-results");
  if (!fs.existsSync(resultsDir)) fs.mkdirSync(resultsDir, { recursive: true });

  const outPath = path.join(resultsDir, `qa-report-${runId}.json`);
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  console.log(`QA report written: ${outPath}`);
  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
  console.error(error?.stack ?? error?.message ?? String(error));
  process.exit(1);
});
