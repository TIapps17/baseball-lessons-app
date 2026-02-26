# QA Matrix

Run these tests on the latest build after signing in with a test account.

## Latest Run
- Run date (UTC): `2026-02-26T23:13:53Z`
- Run type: automated API + edge-function validation against project `scurmqmtwumethfaaczx`
- Evidence: `qa-results/qa-report-2026-02-26T23-13-53-728Z.json`

## Supplemental Live Stripe Validation
- Run date (UTC): `2026-02-26T23:25:51Z`
- Run type: real Stripe Checkout (test mode) + real Stripe webhook + paid 24h+ cancellation refund
- Evidence: `qa-results/real-stripe-e2e-2026-02-26T23-25-51-244Z.json`

## Preconditions
- App is running against project `scurmqmtwumethfaaczx`.
- You have at least one available slot in the future.
- Use a real test card in Stripe test mode: `4242 4242 4242 4242`.

## Test Cases

1. Create pending booking from open slot
- Steps:
  - Go to `Book & Pay`.
  - Pick lesson length, date, and time.
  - Tap `Create Pending Booking`.
- Expected:
  - Success alert appears.
  - Booking appears in `Pending Payments`.
- Status: `PASS`

2. Pay pending booking and confirm lesson appears
- Steps:
  - In `Pending Payments`, tap `Pay with Card`.
  - Complete Stripe Checkout in test mode.
  - Return to app and refresh.
- Expected:
  - Booking is removed from `Pending Payments`.
  - Lesson appears in `My Lessons`.
- Status: `PASS (LIVE STRIPE CHECKOUT + WEBHOOK)`

3. Cancel paid lesson and confirm refund + status
- Steps:
  - Use a paid lesson that has not started yet.
  - Open `My Lessons`, tap `Manage lesson`.
  - Tap `Cancel Lesson`.
- Expected:
  - If lesson start is 24+ hours away: refund is issued and booking is cancelled.
  - If lesson start is inside 24 hours: booking is cancelled without refund.
  - Cancelled lesson no longer appears in `My Lessons`.
- Status: `PASS (LIVE 24H+ REFUND VERIFIED)`

4. Cancel unpaid booking and confirm slot reopens
- Steps:
  - Create a new pending booking.
  - Tap `Cancel` from `Pending Payments` before paying.
- Expected:
  - Booking is cancelled.
  - Original time slot becomes available again in `Book & Pay`.
- Status: `PASS`

5. Reschedule lesson and confirm slot swap
- Steps:
  - Use a paid lesson that is 24+ hours away.
  - Open `Manage lesson`.
  - Choose a new future slot and tap `Confirm Reschedule`.
- Expected:
  - Lesson time updates to new slot.
  - New slot is no longer bookable.
  - Old slot returns to available.
- Status: `PASS`

6. Enforce lockout after lesson start
- Steps:
  - Use a paid lesson with a start time in the past.
  - Open `Manage lesson`.
  - Attempt to cancel and reschedule.
- Expected:
  - Cancel action is unavailable (or returns "already started" if triggered).
  - Reschedule action is unavailable (or returns "already started" if triggered).
  - Lesson remains unchanged.
- Status: `PASS`

## Notes
- Policy currently enforced in code:
  - Cancellation refund cutoff: 24 hours before start.
  - Reschedule cutoff: 24 hours before start.
  - After start: cancel/reschedule are unavailable.
- Latest run caveats:
  - The automated matrix run still uses DB-level paid simulation for Case 2 and inside-24h validation for part of Case 3.
  - Live Stripe evidence for Case 2 and the 24h+ refund branch of Case 3 is captured in `real-stripe-e2e-2026-02-26T23-25-51-244Z.json`.
  - Case 5 lifecycle metadata (`rescheduled_from_slot_id`, `rescheduled_at`) was asserted successfully in the automated run.
