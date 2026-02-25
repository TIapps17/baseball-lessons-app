-- Booking lifecycle fields, slot booking guardrails, booking creation RPC,
-- and Stripe webhook idempotency support.

alter table if exists public.bookings
  add column if not exists cancel_reason text,
  add column if not exists cancelled_at timestamptz,
  add column if not exists rescheduled_at timestamptz,
  add column if not exists rescheduled_from_slot_id uuid;

do $$
begin
  if exists (
    select 1
    from information_schema.tables
    where table_schema = 'public'
      and table_name = 'availability_slots'
  ) then
    alter table public.bookings
      add constraint bookings_rescheduled_from_slot_id_fkey
      foreign key (rescheduled_from_slot_id)
      references public.availability_slots(id)
      on delete set null;
  end if;
exception
  when duplicate_object then
    null;
end $$;

create unique index if not exists bookings_one_active_booking_per_slot_idx
  on public.bookings(slot_id)
  where slot_id is not null and coalesce(status, 'pending') <> 'cancelled';

create table if not exists public.stripe_webhook_events (
  stripe_event_id text primary key,
  event_type text not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz not null default now()
);

create or replace function public.create_pending_booking(
  p_slot_id uuid,
  p_product_id uuid,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slot_start timestamptz;
  v_slot_end timestamptz;
  v_slot_bookable boolean;
  v_booking_id uuid;
  v_existing_booking_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  if auth.uid() is distinct from p_user_id then
    raise exception 'User mismatch';
  end if;

  if p_slot_id is null or p_product_id is null then
    raise exception 'slot_id and product_id are required';
  end if;

  perform 1
  from public.lesson_products lp
  where lp.id = p_product_id;

  if not found then
    raise exception 'Lesson product not found';
  end if;

  select s.start_time, s.end_time, s.is_bookable
    into v_slot_start, v_slot_end, v_slot_bookable
  from public.availability_slots s
  where s.id = p_slot_id
  for update;

  if not found then
    raise exception 'Slot not found';
  end if;

  if coalesce(v_slot_bookable, false) = false then
    raise exception 'Slot is not bookable';
  end if;

  if v_slot_start <= now() then
    raise exception 'Slot must be in the future';
  end if;

  select b.id
    into v_existing_booking_id
  from public.bookings b
  where b.slot_id = p_slot_id
    and coalesce(b.status, 'pending') <> 'cancelled'
  limit 1;

  if v_existing_booking_id is not null then
    raise exception 'Slot already booked';
  end if;

  insert into public.bookings (
    user_id,
    slot_id,
    product_id,
    status,
    payment_status
  )
  values (
    p_user_id,
    p_slot_id,
    p_product_id,
    'pending',
    'unpaid'
  )
  returning id into v_booking_id;

  update public.availability_slots
  set is_bookable = false
  where id = p_slot_id;

  return jsonb_build_object(
    'ok', true,
    'booking_id', v_booking_id,
    'slot_id', p_slot_id,
    'slot_start_time', v_slot_start,
    'slot_end_time', v_slot_end
  );
end;
$$;

grant execute on function public.create_pending_booking(uuid, uuid, uuid) to authenticated;
grant execute on function public.create_pending_booking(uuid, uuid, uuid) to service_role;
