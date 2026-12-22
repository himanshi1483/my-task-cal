-- MyTasks — Notes. Plain notes are protected by RLS like tasks.
-- Locked notes are END-TO-END ENCRYPTED in the browser (AES-256-GCM, key derived from a passphrase
-- with PBKDF2-SHA256). The server only ever stores ciphertext: title and body are both inside enc_payload.

create table mytasks.notes (
  id           uuid primary key default gen_random_uuid(),   -- client may supply it (bound into the ciphertext)
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  title        text,                                         -- plain notes only
  body         text,                                         -- plain notes only
  locked       boolean not null default false,
  enc_payload  text,                                         -- base64 AES-GCM ciphertext of {"title","body"}
  enc_iv       text,                                         -- base64 96-bit IV, unique per save
  pinned       boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  constraint locked_has_no_plaintext check (
    (locked and title is null and body is null and enc_payload is not null and enc_iv is not null)
    or (not locked and enc_payload is null and enc_iv is null)
  ),
  constraint body_size check (coalesce(length(body), 0) + coalesce(length(enc_payload), 0) <= 200000)
);
create index notes_user_idx on mytasks.notes (user_id, updated_at desc) where deleted_at is null;

-- Per-user encryption settings. No key material: only the salt, KDF cost, and a "verifier"
-- (a known string encrypted with the key) so the app can tell whether a passphrase is right.
create table mytasks.note_keys (
  user_id        uuid primary key default auth.uid() references auth.users on delete cascade,
  kdf            text not null default 'PBKDF2-SHA256',
  kdf_iterations int  not null check (kdf_iterations >= 100000),
  salt           text not null,
  verifier       text not null,
  verifier_iv    text not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create trigger notes_updated_at before update on mytasks.notes
  for each row execute function mytasks.set_updated_at();
create trigger note_keys_updated_at before update on mytasks.note_keys
  for each row execute function mytasks.set_updated_at();

alter table mytasks.notes     enable row level security;
alter table mytasks.note_keys enable row level security;

create policy own_notes on mytasks.notes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_note_keys on mytasks.note_keys for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert, update, delete on mytasks.notes, mytasks.note_keys to authenticated;
grant all on mytasks.notes, mytasks.note_keys to service_role;

alter publication supabase_realtime add table mytasks.notes;
