# Launch Checklist

## Product Rules
- Cancellation policy (implemented): full refund when cancelled at least 24 hours before lesson start; inside 24 hours is non-refundable.
- Reschedule policy (implemented): users can reschedule until 24 hours before lesson start.
- Lesson start lockout (implemented): after lesson start, cancel/reschedule are unavailable.
- Confirm lesson products and prices in `lesson_products`.

## Backend Readiness
- Run `supabase db push` to apply latest migrations.
- Deploy functions: `create-checkout-session`, `cancel-booking`, `reschedule-booking`, `stripe-webhook`.
- Verify function secrets are set: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SIGNING_SECRET` (or `STRIPE_WEBHOOK_SECRET`), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ANON_KEY`.
- Ensure Stripe webhook endpoint is subscribed to `checkout.session.completed`.

## QA Matrix
- Create booking from slot -> pending payment appears in Book tab.
- Pay booking with card -> webhook marks booking paid -> lesson appears in My Lessons.
- Cancel paid lesson -> Stripe refund succeeds -> booking status becomes cancelled/refunded.
- Cancel unpaid booking -> booking marked cancelled and slot returns to bookable.
- Reschedule lesson -> old slot reopens and new slot closes.

## Reliability
- Monitor Supabase function logs for webhook signature failures and DB errors.
- Confirm duplicate Stripe event delivery is ignored (idempotency table).
- Verify users cannot double-book same slot.

## Code Health
- Run `npm run verify` and keep it green before release.
- Confirm no unexpected TypeScript/ESLint warnings in editor.
- Confirm app behavior after a fresh start: `npx expo start -c`.

## Current Status
- Core flows implemented: auth, booking, payment, webhook completion, cancel, reschedule.
- Slot lifecycle automation implemented at DB level (booked/pending removes slot, cancel/reschedule restores).
- Policy enforcement implemented: 24-hour refund cutoff for cancellation, 24-hour cutoff for rescheduling, and lockout after lesson start.
- Remaining release work is operational/manual: full QA matrix pass, policy copy confirmation, TestFlight pass, App Store metadata.

## App Store Ops
- Confirm app metadata, privacy policy, and support contact are ready.
- Run a TestFlight beta pass with real user accounts.
- Build production binaries with EAS and submit after QA signoff.
