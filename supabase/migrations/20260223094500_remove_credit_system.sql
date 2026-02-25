-- Remove legacy credit-system objects now that booking is card-only.

drop function if exists public.confirm_booking_with_credit(uuid, uuid);
drop function if exists public.increment_lesson_credits(uuid, integer);

alter table if exists public.profiles
  drop column if exists lesson_credits;

alter table if exists public.lesson_products
  drop column if exists credits_granted;
