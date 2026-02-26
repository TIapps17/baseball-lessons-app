# Baseball Lessons App

Mobile app for booking, paying for, rescheduling, and cancelling baseball lessons using Expo + Supabase + Stripe Checkout.

## Tech Stack
- Expo Router (React Native)
- Supabase Auth + Postgres + Edge Functions
- Stripe Checkout + Stripe webhook

## Prerequisites
- Node.js 20+
- npm 10+
- Expo CLI (`npx expo`)
- EAS CLI (`npm i -g eas-cli`) for App Store builds
- Supabase CLI (`supabase --version`)
- A Supabase project
- A Stripe account (test mode for development)

## Environment Variables
Create `.env` in project root:

```bash
EXPO_PUBLIC_SUPABASE_URL=your_supabase_project_url
EXPO_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
```

## Install and Run App
```bash
npm install
npm run start
```

## Current App Flows
- Auth: sign up, sign in, sign out, forgot/reset password
- Book tab:
  - Create pending booking from available slots + lesson product
  - Pay booking by card (Stripe Checkout)
  - Cancel pending booking
- My Lessons tab:
  - View paid lessons
  - Reschedule lesson
  - Cancel lesson (refunds paid lesson)
- Booking availability behavior:
  - Any active booking (pending payment or paid) removes that time slot from the list.
  - Cancel/reschedule returns time slots to availability when no active booking remains.

## Booking Policy (Current)
- Cancellation: full refund when cancelled at least 24 hours before lesson start.
- Cancellation inside 24 hours: allowed, but non-refundable.
- Reschedule: allowed until 24 hours before lesson start.
- After lesson start time: cancellation and rescheduling are unavailable.

## Supabase Edge Functions In This Repo
Configured in `supabase/config.toml`:
- `create-checkout-session`
- `cancel-booking`
- `reschedule-booking`
- `stripe-webhook`

## Deploy Database Changes
Apply migrations first:

```bash
supabase db push
```

Migrations in this repo include:
- `supabase/migrations/20260221173000_add_credit_support_and_confirm_rpc.sql`
- `supabase/migrations/20260223090000_booking_lifecycle_and_webhook_idempotency.sql`
- `supabase/migrations/20260223094500_remove_credit_system.sql`
- `supabase/migrations/20260225103000_generate_availability_slots_from_february.sql`
- `supabase/migrations/20260225113000_restore_create_pending_booking_rpc.sql`
- `supabase/migrations/20260225120000_create_pending_booking_use_table_defaults.sql`
- `supabase/migrations/20260225123000_sync_slot_bookable_with_booking_lifecycle.sql`
- `supabase/migrations/20260226170500_backfill_lifecycle_schema_objects.sql`

## Deploy Edge Functions
From project root:

```bash
supabase functions deploy create-checkout-session
supabase functions deploy cancel-booking
supabase functions deploy reschedule-booking
supabase functions deploy stripe-webhook
```

Set required function secrets:

```bash
supabase secrets set \
  STRIPE_SECRET_KEY=your_stripe_secret_key \
  STRIPE_WEBHOOK_SIGNING_SECRET=your_stripe_webhook_signing_secret \
  STRIPE_WEBHOOK_SECRET=your_stripe_webhook_signing_secret \
  SUPABASE_URL=your_supabase_project_url \
  SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key \
  ANON_KEY=your_supabase_anon_key
```

## Stripe Webhook Setup
1. Create endpoint in Stripe Dashboard:
   `https://<project-ref>.supabase.co/functions/v1/stripe-webhook`
2. Subscribe to event:
   - `checkout.session.completed`
3. `verify_jwt` must remain `false` for `stripe-webhook` in `supabase/config.toml`.
4. Copy the Stripe endpoint signing secret into `STRIPE_WEBHOOK_SIGNING_SECRET` (or `STRIPE_WEBHOOK_SECRET`).

## Deep Link Return
Stripe success/cancel redirects return users to:
- `baseballlessonsapp://payment-return?status=success`
- `baseballlessonsapp://payment-return?status=cancelled`

Password reset email redirects users to:
- `baseballlessonsapp://reset-password`

Handled by routes:
- `app/payment-return.tsx`
- `app/reset-password.tsx`

## Database Expectations
The app/functions expect these tables/fields:
- `bookings`: `id`, `user_id`, `status`, `payment_status`, `product_id`, `slot_id`, `stripe_checkout_session_id`, `created_at`, `cancel_reason`, `cancelled_at`, `rescheduled_at`, `rescheduled_from_slot_id`
- `lesson_products`: `id`, `title`, `price_cents`
- `availability_slots`: `id`, `start_time`, `end_time`, `is_bookable`
- `profiles`: `id`, `email`, `role`
- `stripe_webhook_events`: `stripe_event_id`, `event_type`, `received_at`, `processed_at`

## Build for App Store (iOS)
1. Review bundle IDs in `app.json`:
   - `expo.ios.bundleIdentifier`
   - `expo.android.package`
2. Log in to Expo:
   ```bash
   eas login
   ```
3. Configure EAS:
   ```bash
   eas build:configure
   ```
4. Create production iOS build:
   ```bash
   eas build --platform ios --profile production
   ```
5. Submit to App Store Connect:
   ```bash
   eas submit --platform ios
   ```

## Troubleshooting
- `Payment setup failed`: verify env vars, function deploy status, and auth session.
- Webhook not updating booking status: check Stripe endpoint URL, signing secret, and function logs.
- Refund on cancel fails: verify `STRIPE_SECRET_KEY` and booking has `stripe_checkout_session_id`.
- Empty lists: verify RLS policies and table data.

## Launch Checklist
See `LAUNCH_CHECKLIST.md`.

## QA Matrix
See `QA_MATRIX.md` for step-by-step pass/fail validation before release.

## Lint
```bash
npm run lint
```

## Quality Checks
```bash
npm run verify
```

## Live Stripe QA (Case 2 + Case 3)
Runs real Stripe Checkout (test mode), waits for webhook processing, then validates 24h+ paid cancellation refund:

```bash
npm run qa:stripe-real
```

To force headless mode (if your environment supports it):

```bash
$env:STRIPE_CHECKOUT_HEADLESS="1"; npm run qa:stripe-real
```

CI runs the same verification via `.github/workflows/verify.yml`.
