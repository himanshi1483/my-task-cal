# MyTasks

Personal tasks, ideas and calendar — one Angular PWA for phone and desktop, synced through Supabase.

- **Frontend:** Angular 22 (standalone, signals, zoneless), Angular service worker (installable PWA + Web Push)
- **Backend:** Supabase — Postgres in its own `mytasks` schema, email + password sign-in, Realtime sync, Edge Function for reminders
- **Design:** "Quiet Ink" canvas (four themes: Ink, Midnight, Sage, Plum), Outfit typeface

Built commercial-ready from day one: every table has `user_id` + row-level security, no personal data is hardcoded (timezone comes from the device), and every secret stays server-side.

## Run it

```bash
npm install
npm start            # http://localhost:4200
```

## One-time setup checklist

The database schema and the reminder function are **already applied/deployed** to the Supabase project. What's left:

1. **Expose the schema to the API** — Supabase Dashboard → Project Settings → Data API → *Exposed schemas* → add `mytasks` → Save.
   (Without this the app gets "schema must be one of…" errors.)
2. **Email sign-in** — Supabase → Authentication → Sign In / Providers → **Email** must be enabled (it is by default).
   "Confirm email" on = new accounts get a confirmation link first; off = instant sign-up.
3. **Redirect URLs** — Supabase → Authentication → URL Configuration: Site URL = your production URL
   (`https://my-task-cal.himanshi11dwivedi.workers.dev`); redirect URLs: that URL + `/**` and `http://localhost:4200/**`.
   Confirmation and password-reset emails link back here.
4. **Reminders (Web Push)**
   1. Generate keys: `npx web-push generate-vapid-keys`
   2. Supabase → Edge Functions → Secrets: add `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:you@…`) and `CRON_SECRET` (any long random string).
   3. Supabase → SQL editor, run once (same random string as `CRON_SECRET`):
      ```sql
      select vault.create_secret('https://vmjwoohldyimuvppsgpv.supabase.co', 'mytasks_project_url');
      select vault.create_secret('<same long random string>', 'mytasks_cron_secret');
      ```
   4. Paste the **public** VAPID key into `src/environments/environment.ts` → `vapidPublicKey`.
   5. Deploy over HTTPS, install the app on your phone (Chrome → Add to Home screen), open Settings → *Turn on notifications*.

   Never commit the VAPID private key or the service-role key.

## Structure

```
src/app/
  core/       supabase client, auth (email + password, reset), tasks store (+ realtime), recurrence, push, theme, models
  shared/     task-row (tickable task line)
  shell/      bottom tab bar (phone) / side rail (desktop)
  features/   login (+ reset-password) · today · calendar (day cards + month grid/list) · ideas · editor · settings
supabase/
  migrations/ 20261222000000_mytasks_init.sql   (applied)
  functions/  mytasks-send-reminders            (deployed)
```

## How the data works

- A **recurring task is one row**; the client expands occurrences (`core/recurrence.ts`) with the same rule as the DB (start + n×step, month-end clamped).
- Ticking off one occurrence writes a row to `task_occurrences`; one-off tasks just flip `status`.
- Deletes are **soft** (`deleted_at`) so other devices hear about them through Realtime.
- Reminders: a DB trigger keeps `reminder_jobs` in sync with each task → `pg_cron` calls the Edge Function every minute → Web Push to every subscribed device.

## Next milestones

1. ~~Calendar: swipeable day cards + Month (Grid heat map / List agenda)~~ ✅
2. Desktop layout: day cards row + Unscheduled panel (drag with `@angular/cdk`)
3. Week view, multi-day banners, "Up next" + countdown strip (see build plan)
