-- Add credit support and booking confirmation RPC.

alter table if exists public.profiles
  add column if not exists lesson_credits integer not null default 0;

alter table if exists public.lesson_products
  add column if not exists credits_granted integer not null default 1;

create or replace function public.increment_lesson_credits(
  p_user_id uuid,
  p_amount integer
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current integer;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'p_amount must be > 0';
  end if;

  select lesson_credits into v_current
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    raise exception 'Profile not found';
  end if;

  update public.profiles
  set lesson_credits = coalesce(lesson_credits, 0) + p_amount
  where id = p_user_id;

  return coalesce(v_current, 0) + p_amount;
end;
$$;

create or replace function public.confirm_booking_with_credit(
  p_booking_id uuid,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking_status text;
  v_payment_status text;
  v_credits integer;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  if auth.uid() is distinct from p_user_id then
    raise exception 'User mismatch';
  end if;

  select b.status, b.payment_status
    into v_booking_status, v_payment_status
  from public.bookings b
  where b.id = p_booking_id
    and b.user_id = p_user_id
  for update;

  if not found then
    raise exception 'Booking not found';
  end if;

  if v_booking_status = 'cancelled' then
    raise exception 'Cannot confirm a cancelled booking';
  end if;

  if coalesce(v_payment_status, 'unpaid') = 'paid' then
    return jsonb_build_object(
      'ok', true,
      'already_paid', true,
      'booking_id', p_booking_id
    );
  end if;

  select p.lesson_credits
    into v_credits
  from public.profiles p
  where p.id = p_user_id
  for update;

  if not found then
    raise exception 'Profile not found';
  end if;

  if coalesce(v_credits, 0) < 1 then
    raise exception 'Not enough lesson credits';
  end if;

  update public.profiles
  set lesson_credits = lesson_credits - 1
  where id = p_user_id;

  update public.bookings
  set payment_status = 'paid',
      status = 'confirmed'
  where id = p_booking_id;

  return jsonb_build_object(
    'ok', true,
    'booking_id', p_booking_id,
    'credits_remaining', v_credits - 1
  );
end;
$$;

grant execute on function public.increment_lesson_credits(uuid, integer) to service_role;
grant execute on function public.confirm_booking_with_credit(uuid, uuid) to authenticated;
grant execute on function public.confirm_booking_with_credit(uuid, uuid) to service_role;
