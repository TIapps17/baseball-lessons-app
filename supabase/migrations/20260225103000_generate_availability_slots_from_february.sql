-- Build reusable availability-slot generation and seed daily slots
-- from February 1, 2026 onward.

create index if not exists availability_slots_start_time_idx
  on public.availability_slots(start_time);

create or replace function public.ensure_availability_slots(
  p_start_date date,
  p_end_date date,
  p_day_start time default time '08:00',
  p_day_end time default time '17:00',
  p_step_minutes integer default 30,
  p_slot_duration_minutes integer default 60,
  p_timezone text default 'America/Denver',
  p_created_by uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_created_by uuid;
  v_day date;
  v_minutes integer;
  v_max_minutes integer;
  v_start_ts timestamptz;
  v_inserted integer := 0;
  v_skipped integer := 0;
begin
  if p_start_date is null or p_end_date is null then
    raise exception 'p_start_date and p_end_date are required';
  end if;

  if p_end_date < p_start_date then
    raise exception 'p_end_date must be on or after p_start_date';
  end if;

  if p_step_minutes is null or p_step_minutes <= 0 then
    raise exception 'p_step_minutes must be > 0';
  end if;

  if p_slot_duration_minutes is null or p_slot_duration_minutes <= 0 then
    raise exception 'p_slot_duration_minutes must be > 0';
  end if;

  if p_day_end < p_day_start then
    raise exception 'p_day_end must be >= p_day_start';
  end if;

  select coalesce(
    p_created_by,
    (
      select s.created_by
      from public.availability_slots s
      where s.created_by is not null
      order by s.created_at asc nulls last
      limit 1
    ),
    (
      select p.id
      from public.profiles p
      where coalesce(p.role, '') in ('coach', 'admin')
      order by p.created_at asc nulls last
      limit 1
    ),
    (
      select p.id
      from public.profiles p
      order by p.created_at asc nulls last
      limit 1
    )
  )
  into v_created_by;

  if v_created_by is null then
    raise exception 'Unable to determine created_by; pass p_created_by explicitly';
  end if;

  v_max_minutes := floor(extract(epoch from (p_day_end - p_day_start)) / 60)::integer;

  for v_day in
    select gs::date
    from generate_series(p_start_date, p_end_date, interval '1 day') gs
  loop
    v_minutes := 0;
    while v_minutes <= v_max_minutes loop
      v_start_ts := (
        (
          v_day
          + p_day_start
          + make_interval(mins => v_minutes)
        ) at time zone p_timezone
      );

      insert into public.availability_slots (
        start_time,
        end_time,
        is_bookable,
        created_by
      )
      select
        v_start_ts,
        v_start_ts + make_interval(mins => p_slot_duration_minutes),
        true,
        v_created_by
      where not exists (
        select 1
        from public.availability_slots s
        where s.start_time = v_start_ts
      );

      if found then
        v_inserted := v_inserted + 1;
      else
        v_skipped := v_skipped + 1;
      end if;

      v_minutes := v_minutes + p_step_minutes;
    end loop;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'start_date', p_start_date,
    'end_date', p_end_date,
    'day_start', p_day_start,
    'day_end', p_day_end,
    'step_minutes', p_step_minutes,
    'slot_duration_minutes', p_slot_duration_minutes,
    'timezone', p_timezone,
    'inserted', v_inserted,
    'skipped_existing', v_skipped
  );
end;
$$;

revoke all on function public.ensure_availability_slots(
  date,
  date,
  time,
  time,
  integer,
  integer,
  text,
  uuid
) from public;

grant execute on function public.ensure_availability_slots(
  date,
  date,
  time,
  time,
  integer,
  integer,
  text,
  uuid
) to service_role;

select public.ensure_availability_slots(
  p_start_date => date '2026-02-01',
  p_end_date => greatest(date '2026-12-31', (current_date + interval '365 days')::date),
  p_day_start => time '08:00',
  p_day_end => time '17:00',
  p_step_minutes => 30,
  p_slot_duration_minutes => 60,
  p_timezone => 'America/Denver'
);
