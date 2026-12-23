# MyTasks

Personal tasks, ideas and calendar — one Angular PWA for phone and desktop, synced through Supabase.

- **Frontend:** Angular 22 (standalone, signals, zoneless), Angular service worker (installable PWA + Web Push)
- **Backend:** Supabase — Postgres in its own `mytasks` schema, email + password or Google sign-in, Realtime sync, Edge Function for reminders
- **Design:** "Quiet Ink" canvas (ten themes: Ink, Apricot, Rose, Plum, Sage, Ocean; dark: Midnight, Plum Night, Espresso, Forest), Dosis typeface (Light, Regular, Medium)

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
   **Google (optional)** — enable **Google** on the same page with a Google Cloud OAuth client (type *Web application*, redirect URI
   `https://<project-ref>.supabase.co/auth/v1/callback`). The button appears by itself once it is on. The client secret goes in Supabase only.
3. **Redirect URLs** — Supabase → Authentication → URL Configuration: Site URL = your production URL
   (`https://my-task-cal.himanshi11dwivedi.workers.dev`); redirect URLs: that URL + `/**` and `http://localhost:4200/**`.
   Confirmation and password-reset emails link back here.
4. **Reminders (Web Push)** — fully automatic: the server generates its push keys on first run and keeps them in
   Supabase Vault (encrypted); the app fetches only the public key. Nothing to paste anywhere.
   On your phone: open the site in Chrome → ⋮ → *Add to Home screen*, open it from there → Settings → *Turn on notifications*.
   (New environment? Run once: `select mytasks.ensure_server_secret('mytasks_project_url', 'https://<ref>.supabase.co');`)

## Structure

```
src/app/
  core/       supabase client, auth (email + password, reset), tasks store (+ realtime), recurrence, push, theme, models
  shared/     task-row (tickable task line)
  shell/      bottom tab bar (phone) / side rail (desktop)
  features/   login (+ reset-password) · today · calendar (days / week / month) · ideas · notes · editor · settings
supabase/
  migrations/ …init.sql, …server_secrets.sql, …countdown.sql  (all applied)
  functions/  mytasks-send-reminders            (deployed)
```

## How the data works

- A **recurring task is one row**; the client expands occurrences (`core/recurrence.ts`) with the same rule as the DB (start + n×step, month-end clamped).
- Ticking off one occurrence writes a row to `task_occurrences`; one-off tasks just flip `status`.
- Deletes are **soft** (`deleted_at`) so other devices hear about them through Realtime.
- Editing/deleting **one occurrence** of a repeating task ("just this one") detaches it: the occurrence is marked `archived`
  in `task_occurrences` (skipped by the calendar and the reminder scheduler) and a one-off copy is created with the changes.
- **Drag to reschedule** keeps time of day and length; dragging a repeating task moves just that occurrence (same detach rule).
- Reminders: a DB trigger keeps `reminder_jobs` in sync with each task → `pg_cron` calls the Edge Function every minute → Web Push to every subscribed device.

## Locked notes (end-to-end encryption)

- Passphrase → **PBKDF2-SHA256, 600k iterations**, random 16-byte salt → **AES-256-GCM** key, non-extractable, **memory only**.
- Each save uses a fresh 96-bit IV; AAD = `user_id:note_id`, so ciphertext can't be moved to another note or account.
- Supabase stores only ciphertext + IV per note, and salt / iteration count / a verifier per user (`mytasks.note_keys`).
  A database constraint rejects any locked row that contains plaintext.
- Auto-locks after 5 minutes idle, after 1 minute in the background, on reload and on sign-out.
- **No recovery**: a forgotten passphrase means those notes can't be decrypted by anyone.
- Note types: **text**, **checklist**, **passwords** (a table of website / username / password). Password notes are always
  encrypted — the database rejects an unencrypted one — and search and card previews never include passwords.
- Tests: `npm run test:crypto` (wrong key, tampering, moved ciphertext, unicode, long notes).

## Next milestones

1. ~~Calendar: swipeable day cards + Month (Grid heat map / List agenda)~~ ✅
2. ~~Desktop layout: day cards row + Unscheduled panel (drag with `@angular/cdk`)~~ ✅
3. ~~Week view, multi-day banners, "Up next" + countdown strip~~ ✅
4. ~~Notes with end-to-end encrypted locked notes~~ ✅
