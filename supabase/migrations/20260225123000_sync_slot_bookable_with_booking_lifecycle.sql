-- Keep availability_slots.is_bookable in sync with booking lifecycle.
-- Active booking (including pending payment) => slot not bookable.
-- Cancelled/rescheduled away => slot bookable again when no other active booking exists.

create or replace function public.recompute_slot_bookable(p_slot_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_slot_id is null then
    return;
  end if;

  update public.availability_slots s
  set is_bookable = not exists (
    select 1
    from public.bookings b
    where b.slot_id = p_slot_id
      and coalesce(b.status, 'pending') <> 'cancelled'
  )
  where s.id = p_slot_id;
end;
$$;

create or replace function public.sync_slot_bookable_from_booking()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform public.recompute_slot_bookable(new.slot_id);
    return new;
  end if;

  if tg_op = 'UPDATE' then
    perform public.recompute_slot_bookable(old.slot_id);
    perform public.recompute_slot_bookable(new.slot_id);
    return new;
  end if;

  if tg_op = 'DELETE' then
    perform public.recompute_slot_bookable(old.slot_id);
    return old;
  end if;

  return null;
end;
$$;

drop trigger if exists bookings_sync_slot_bookable_trg on public.bookings;

create trigger bookings_sync_slot_bookable_trg
after insert or update or delete on public.bookings
for each row
execute function public.sync_slot_bookable_from_booking();

-- Backfill current state in case any rows drifted.
update public.availability_slots s
set is_bookable = not exists (
  select 1
  from public.bookings b
  where b.slot_id = s.id
    and coalesce(b.status, 'pending') <> 'cancelled'
);
