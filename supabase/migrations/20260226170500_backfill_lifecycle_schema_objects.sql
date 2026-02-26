-- Backfill migration to repair lifecycle objects in environments where
-- historical migrations were marked applied but key objects are missing.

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
