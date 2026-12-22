-- MyTasks — server-side secrets live in Supabase Vault (encrypted), never in code or the client.
-- * mytasks_project_url   : where pg_cron sends the reminder call
-- * mytasks_cron_secret   : shared secret between pg_cron and the Edge Function (random, generated here)
-- * mytasks_vapid_public / mytasks_vapid_private : Web Push keys, generated once by the Edge Function
-- Only service_role (the Edge Function) can read secrets; signed-in users can read the VAPID *public* key.

create or replace function mytasks.get_server_secret(p_name text)
returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets
  where name = p_name and p_name like 'mytasks\_%'
  limit 1;
$$;

-- Insert-once: if another call created it first, keep the existing value.
create or replace function mytasks.ensure_server_secret(p_name text, p_value text)
returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_name not like 'mytasks\_%' then
    raise exception 'secret name must start with mytasks_';
  end if;
  if not exists (select 1 from vault.secrets where name = p_name) then
    begin
      perform vault.create_secret(p_value, p_name, 'MyTasks server secret');
    exception when unique_violation then
      null; -- created concurrently
    end;
  end if;
  return (select decrypted_secret from vault.decrypted_secrets where name = p_name limit 1);
end $$;

-- Public key for browsers to subscribe with (safe to share by design).
create or replace function mytasks.vapid_public_key()
returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'mytasks_vapid_public' limit 1;
$$;

revoke execute on function mytasks.get_server_secret(text)          from public, anon, authenticated;
revoke execute on function mytasks.ensure_server_secret(text, text) from public, anon, authenticated;
revoke execute on function mytasks.vapid_public_key()               from public, anon;
grant  execute on function mytasks.get_server_secret(text)          to service_role;
grant  execute on function mytasks.ensure_server_secret(text, text) to service_role;
grant  execute on function mytasks.vapid_public_key()               to authenticated, service_role;

-- Cron secret: random, generated in the database (nobody ever sees it).
do $$
begin
  perform mytasks.ensure_server_secret(
    'mytasks_cron_secret',
    replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
  );
end $$;

-- The project URL is per-environment config, set once outside migrations:
--   select mytasks.ensure_server_secret('mytasks_project_url', 'https://<project-ref>.supabase.co');
