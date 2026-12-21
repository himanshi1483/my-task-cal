-- MyTasks — initial schema, isolated in its own `mytasks` schema so it can share
-- a Supabase project with other apps (and be moved to its own project later).
-- Multi-user from day one: every table has user_id + row-level security.
-- Requires extensions pg_cron, pg_net, supabase_vault (enabled on Supabase).

create schema if not exists mytasks;

grant usage on schema mytasks to anon, authenticated, service_role;
alter default privileges in schema mytasks grant all on tables    to authenticated, service_role;
alter default privileges in schema mytasks grant all on sequences to authenticated, service_role;

set search_path = mytasks, public;

-- ---------- Types ----------
create type mytasks.task_kind   as enum ('task', 'idea');
create type mytasks.task_status as enum ('todo', 'done', 'archived');
create type mytasks.repeat_freq as enum ('daily', 'weekly', 'monthly', 'yearly');

-- ---------- Helpers ----------
create or replace function mytasks.set_updated_at() returns trigger
language plpgsql set search_path = mytasks as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------- Lists ----------
create table mytasks.lists (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  name        text not null,
  color       text,                       -- token name, e.g. 'work' | 'home' | 'health' | 'personal'
  sort_order  int  not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz                 -- soft delete so other devices see the removal
);
create index lists_user_idx on mytasks.lists (user_id) where deleted_at is null;

-- ---------- Tasks (and ideas) ----------
-- A recurring task is ONE row; occurrences are expanded on the client.
-- Per-occurrence completion/moves live in task_occurrences.
create table mytasks.tasks (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null default auth.uid() references auth.users on delete cascade,
  list_id               uuid references mytasks.lists on delete set null,
  kind                  mytasks.task_kind   not null default 'task',
  title                 text        not null check (length(title) between 1 and 500),
  notes                 text,
  status                mytasks.task_status not null default 'todo',
  priority              smallint    not null default 0 check (priority between 0 and 3),

  start_at              timestamptz,          -- null = unscheduled (inbox / idea)
  end_at                timestamptz,
  all_day               boolean     not null default false,
  timezone              text        not null, -- IANA zone sent by the client; no hardcoded default

  repeat_freq           mytasks.repeat_freq,
  repeat_interval       smallint    not null default 1 check (repeat_interval > 0),
  repeat_until          timestamptz,

  remind_minutes_before int[]       not null default '{}',

  completed_at          timestamptz,
  sort_order            int         not null default 0,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  deleted_at            timestamptz,

  constraint end_after_start    check (end_at is null or start_at is null or end_at >= start_at),
  constraint repeat_needs_start check (repeat_freq is null or start_at is not null),
  constraint valid_timezone     check (now() at time zone timezone is not null)
);
create index tasks_user_start_idx on mytasks.tasks (user_id, start_at) where deleted_at is null;
create index tasks_user_kind_idx  on mytasks.tasks (user_id, kind, status) where deleted_at is null;
create index tasks_list_idx       on mytasks.tasks (list_id);

-- ---------- Per-occurrence overrides for recurring tasks ----------
create table mytasks.task_occurrences (
  task_id         uuid not null references mytasks.tasks on delete cascade,
  user_id         uuid not null default auth.uid() references auth.users on delete cascade,
  original_start  timestamptz not null,
  status          mytasks.task_status not null default 'done',
  start_at        timestamptz,
  end_at          timestamptz,
  updated_at      timestamptz not null default now(),
  primary key (task_id, original_start)
);
create index occ_user_idx on mytasks.task_occurrences (user_id);

-- ---------- Web Push subscriptions (one per device/browser) ----------
create table mytasks.push_subscriptions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  endpoint      text not null unique,
  p256dh        text not null,
  auth          text not null,
  device_label  text,
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz
);
create index push_user_idx on mytasks.push_subscriptions (user_id);

-- ---------- Reminder queue (server-only) ----------
create table mytasks.reminder_jobs (
  id                bigint generated always as identity primary key,
  task_id           uuid not null references mytasks.tasks on delete cascade,
  user_id           uuid not null references auth.users on delete cascade,
  occurrence_start  timestamptz not null,
  fire_at           timestamptz not null,
  sent_at           timestamptz,
  unique (task_id, occurrence_start, fire_at)
);
create index reminder_jobs_due_idx on mytasks.reminder_jobs (fire_at) where sent_at is null;
create index reminder_jobs_user_idx on mytasks.reminder_jobs (user_id);

-- ---------- Privileges ----------
grant select, insert, update, delete on mytasks.lists, mytasks.tasks, mytasks.task_occurrences, mytasks.push_subscriptions to authenticated;
grant all on all tables in schema mytasks to service_role;
grant all on all sequences in schema mytasks to service_role;
revoke all on mytasks.reminder_jobs from anon, authenticated;

-- ---------- updated_at triggers ----------
create trigger lists_updated_at before update on mytasks.lists
  for each row execute function mytasks.set_updated_at();
create trigger tasks_updated_at before update on mytasks.tasks
  for each row execute function mytasks.set_updated_at();
create trigger occ_updated_at before update on mytasks.task_occurrences
  for each row execute function mytasks.set_updated_at();

-- ---------- Row Level Security ----------
alter table mytasks.lists              enable row level security;
alter table mytasks.tasks              enable row level security;
alter table mytasks.task_occurrences   enable row level security;
alter table mytasks.push_subscriptions enable row level security;
alter table mytasks.reminder_jobs      enable row level security;  -- no policies: server-only

create policy own_lists on mytasks.lists for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_tasks on mytasks.tasks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_occurrences on mytasks.task_occurrences for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_push_subs on mytasks.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- A list or task may only point at a list the same user owns.
create or replace function mytasks.check_list_owner() returns trigger
language plpgsql security definer set search_path = mytasks as $$
begin
  if new.list_id is not null and not exists (
    select 1 from mytasks.lists l where l.id = new.list_id and l.user_id = new.user_id
  ) then
    raise exception 'list does not belong to user';
  end if;
  return new;
end $$;
create trigger tasks_list_owner before insert or update of list_id, user_id on mytasks.tasks
  for each row execute function mytasks.check_list_owner();

-- ---------- Realtime (phone <-> desktop sync) ----------
alter publication supabase_realtime add table mytasks.lists, mytasks.tasks, mytasks.task_occurrences;

-- ---------- Recurrence: next occurrence strictly after a timestamp ----------
create or replace function mytasks.next_occurrence(t mytasks.tasks, after_ts timestamptz)
returns timestamptz
language plpgsql stable set search_path = mytasks as $$
declare
  local_base timestamp;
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
    v := (local_base + step * n) at time zone t.timezone;   -- start + n*step: no month-end drift
    if t.repeat_until is not null and v > t.repeat_until then
      return null;
    end if;
    exit when v > after_ts and not exists (
      select 1 from mytasks.task_occurrences o
      where o.task_id = t.id and o.original_start = v and o.status <> 'todo'
    );
    n := n + 1;
    if n > 20000 then return null; end if;
  end loop;
  return v;
end $$;

-- ---------- (Re)build pending reminder jobs for one task ----------
create or replace function mytasks.schedule_reminders(p_task_id uuid)
returns void
language plpgsql security definer set search_path = mytasks as $$
declare
  t         mytasks.tasks;
  occ       timestamptz;
  eff_start timestamptz;
  inserted  int;
  tries     int := 0;
begin
  delete from mytasks.reminder_jobs where task_id = p_task_id and sent_at is null;

  select * into t from mytasks.tasks where id = p_task_id;
  if not found
     or t.deleted_at is not null
     or t.status <> 'todo'
     or t.kind <> 'task'
     or cardinality(t.remind_minutes_before) = 0 then
    return;
  end if;

  occ := now();
  loop
    tries := tries + 1;
    occ := mytasks.next_occurrence(t, occ);
    exit when occ is null or tries > 3;

    select o.start_at into eff_start
    from mytasks.task_occurrences o
    where o.task_id = t.id and o.original_start = occ;
    eff_start := coalesce(eff_start, occ);

    insert into mytasks.reminder_jobs (task_id, user_id, occurrence_start, fire_at)
    select t.id, t.user_id, occ, eff_start - make_interval(mins => m)
    from unnest(t.remind_minutes_before) as m
    where eff_start - make_interval(mins => m) > now()
    on conflict do nothing;

    get diagnostics inserted = row_count;
    exit when inserted > 0;
  end loop;
end $$;

create or replace function mytasks.tasks_reschedule_trg() returns trigger
language plpgsql security definer set search_path = mytasks as $$
begin
  perform mytasks.schedule_reminders(new.id);
  return null;
end $$;

create or replace function mytasks.occ_reschedule_trg() returns trigger
language plpgsql security definer set search_path = mytasks as $$
begin
  perform mytasks.schedule_reminders(coalesce(new.task_id, old.task_id));
  return null;
end $$;

create trigger tasks_reschedule
  after insert or update of start_at, status, kind, repeat_freq, repeat_interval, repeat_until,
                            remind_minutes_before, deleted_at, timezone
  on mytasks.tasks for each row execute function mytasks.tasks_reschedule_trg();

create trigger occ_reschedule
  after insert or update or delete on mytasks.task_occurrences
  for each row execute function mytasks.occ_reschedule_trg();

-- ---------- Atomically claim due reminders (Edge Function only) ----------
create or replace function mytasks.claim_due_reminders(batch int default 200)
returns table (job_id bigint, task_id uuid, user_id uuid, title text,
               occurrence_start timestamptz, timezone text, all_day boolean)
language sql security definer set search_path = mytasks as $$
  with due as (
    select id from mytasks.reminder_jobs
    where sent_at is null and fire_at <= now()
    order by fire_at
    limit batch
    for update skip locked
  )
  update mytasks.reminder_jobs r
     set sent_at = now()
    from due, mytasks.tasks t
   where r.id = due.id and t.id = r.task_id
  returning r.id, r.task_id, r.user_id, t.title, r.occurrence_start, t.timezone, t.all_day;
$$;

-- Lock down server-side functions: only service_role (Edge Function) may call them.
revoke execute on function mytasks.schedule_reminders(uuid)  from public, anon, authenticated;
revoke execute on function mytasks.claim_due_reminders(int)  from public, anon, authenticated;
revoke execute on function mytasks.next_occurrence(mytasks.tasks, timestamptz) from public, anon;
revoke execute on function mytasks.tasks_reschedule_trg()    from public, anon, authenticated;
revoke execute on function mytasks.occ_reschedule_trg()      from public, anon, authenticated;
revoke execute on function mytasks.check_list_owner()        from public, anon, authenticated;
grant  execute on function mytasks.schedule_reminders(uuid)  to service_role;
grant  execute on function mytasks.claim_due_reminders(int)  to service_role;

reset search_path;

-- ---------- Cron: drain the reminder queue every minute ----------
-- Needs two Vault secrets (set once in the SQL editor, never committed):
--   select vault.create_secret('https://<project-ref>.supabase.co', 'mytasks_project_url');
--   select vault.create_secret('<long random string>',             'mytasks_cron_secret');
-- The same cron secret is set as the Edge Function secret CRON_SECRET.
select cron.schedule(
  'mytasks-send-reminders',
  '* * * * *',
  $cron$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'mytasks_project_url')
               || '/functions/v1/mytasks-send-reminders',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'mytasks_cron_secret')),
    body    := '{}'::jsonb
  )
  where exists (select 1 from vault.decrypted_secrets where name = 'mytasks_project_url');
  $cron$
);
