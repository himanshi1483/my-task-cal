-- MyTasks — repeat on chosen days of the week (Weekdays, Weekends, custom).
-- repeat_days holds day numbers 0 = Sunday … 6 = Saturday (same as JS getDay() / Postgres dow),
-- and only applies to daily repeats: "every day, but only on these days".

alter table mytasks.tasks add column repeat_days smallint[];

alter table mytasks.tasks add constraint repeat_days_valid check (
  repeat_days is null or (
    repeat_freq = 'daily'
    and cardinality(repeat_days) between 1 and 7
    and repeat_days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]
  )
);

create or replace function mytasks.next_occurrence(t mytasks.tasks, after_ts timestamptz)
returns timestamptz
language plpgsql stable set search_path = mytasks as $$
declare
  local_base timestamp;
  local_v    timestamp;
  step       interval;
  v          timestamptz;
  n          int := 0;
begin
  if t.start_at is null then
    return null;
  end if;
  if t.repeat_freq is null then
    return case when t.start_at > after_ts then t.start_at end;
  end if;
  local_base := t.start_at at time zone t.timezone;
  step := case t.repeat_freq
    when 'daily'   then make_interval(days   => t.repeat_interval)
    when 'weekly'  then make_interval(weeks  => t.repeat_interval)
    when 'monthly' then make_interval(months => t.repeat_interval)
    when 'yearly'  then make_interval(years  => t.repeat_interval)
  end;
  loop
    local_v := local_base + step * n;                  -- start + n*step: no month-end drift
    v := local_v at time zone t.timezone;
    if t.repeat_until is not null and v > t.repeat_until then
      return null;
    end if;
    exit when v > after_ts
      and (t.repeat_days is null or extract(dow from local_v)::smallint = any (t.repeat_days))
      and not exists (
        select 1 from mytasks.task_occurrences o
        where o.task_id = t.id and o.original_start = v and o.status <> 'todo'
      );
    n := n + 1;
    if n > 20000 then return null; end if;
  end loop;
  return v;
end $$;

-- reminders must be rebuilt when the chosen days change
drop trigger if exists tasks_reschedule on mytasks.tasks;
create trigger tasks_reschedule
  after insert or update of start_at, status, kind, repeat_freq, repeat_interval, repeat_until, repeat_days,
    remind_minutes_before, deleted_at, timezone
  on mytasks.tasks for each row execute function mytasks.tasks_reschedule_trg();
