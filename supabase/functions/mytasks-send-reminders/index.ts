// Supabase Edge Function: mytasks-send-reminders
// Called every minute by pg_cron (job "mytasks-send-reminders").
// Deployed with verify_jwt = false: it authenticates the caller with the x-cron-secret header.
//
// Edge Function secrets (Dashboard → Edge Functions → Secrets):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY   → from `npx web-push generate-vapid-keys`
//   VAPID_SUBJECT                         → mailto:you@example.com
//   CRON_SECRET                           → same value as Vault secret `mytasks_cron_secret`
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.

import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

type Job = {
  job_id: number;
  task_id: string;
  user_id: string;
  title: string;
  occurrence_start: string;
  timezone: string;
  all_day: boolean;
};

const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`Missing secret ${k}`);
  return v;
};

function formatWhen(job: Job): string {
  const opts: Intl.DateTimeFormatOptions = job.all_day
    ? { weekday: 'short', day: 'numeric', month: 'short', timeZone: job.timezone }
    : { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: job.timezone };
  return new Intl.DateTimeFormat('en-AU', opts).format(new Date(job.occurrence_start));
}

// Constant-time string compare for the shared secret
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  let cronSecret: string;
  try {
    cronSecret = env('CRON_SECRET');
    webpush.setVapidDetails(env('VAPID_SUBJECT'), env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));
  } catch (e) {
    console.error(String(e));
    return new Response('not configured', { status: 503 });
  }
  if (!safeEqual(req.headers.get('x-cron-secret') ?? '', cronSecret)) {
    return new Response('forbidden', { status: 403 });
  }

  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false },
    db: { schema: 'mytasks' },
  });

  const { data, error } = await db.rpc('claim_due_reminders', { batch: 200 });
  if (error) {
    console.error('claim failed', error.message);
    return new Response(error.message, { status: 500 });
  }
  const jobs = (data ?? []) as Job[];
  if (!jobs.length) return Response.json({ jobs: 0 });

  const userIds = [...new Set(jobs.map((j) => j.user_id))];
  const { data: subs, error: subsErr } = await db
    .from('push_subscriptions')
    .select('id, user_id, endpoint, p256dh, auth')
    .in('user_id', userIds);
  if (subsErr) console.error('subs failed', subsErr.message);

  let sent = 0;
  const dead: string[] = [];

  for (const job of jobs) {
    // Payload format understood by Angular's service worker (ngsw)
    const payload = JSON.stringify({
      notification: {
        title: job.title,
        body: formatWhen(job),
        tag: `${job.task_id}:${job.occurrence_start}`,
        icon: '/icons/icon-192x192.png',
        data: {
          onActionClick: {
            default: { operation: 'navigateLastFocusedOrOpen', url: `/task/${job.task_id}` },
          },
        },
      },
    });

    for (const s of (subs ?? []).filter((s) => s.user_id === job.user_id)) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          payload,
          { TTL: 60 * 60, urgency: 'high' },
        );
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) dead.push(s.id); // unsubscribed / app removed
        else console.error('push failed', code);
      }
    }
  }

  if (dead.length) await db.from('push_subscriptions').delete().in('id', dead);

  // Queue the next occurrence for recurring tasks
  for (const taskId of new Set(jobs.map((j) => j.task_id))) {
    await db.rpc('schedule_reminders', { p_task_id: taskId });
  }

  return Response.json({ jobs: jobs.length, sent, removedSubs: dead.length });
});
