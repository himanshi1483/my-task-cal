-- MyTasks — "count down to this" flag: shows a countdown card on Today ("23 days to …").
alter table mytasks.tasks add column if not exists countdown boolean not null default false;

create index if not exists tasks_user_countdown_idx
  on mytasks.tasks (user_id, start_at)
  where countdown and deleted_at is null;
