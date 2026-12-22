-- MyTasks — note types: text, checklist, passwords (a table of website / username / password).
-- Checklist items of a plain note live in `items` (jsonb). For locked notes the items are inside the
-- encrypted payload instead, so `items` must be null. Password notes can never be stored unencrypted.

alter table mytasks.notes
  add column kind  text  not null default 'text',
  add column items jsonb;

alter table mytasks.notes
  add constraint kind_valid              check (kind in ('text', 'checklist', 'passwords')),
  add constraint passwords_always_locked check (kind <> 'passwords' or locked),
  add constraint locked_items_encrypted  check (not locked or items is null),
  add constraint items_shape             check (items is null or (jsonb_typeof(items) = 'array' and pg_column_size(items) <= 200000));
