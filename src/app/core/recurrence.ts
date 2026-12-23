import { Task } from './models';

const DAY_MS = 86_400_000;

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

/**
 * The n-th occurrence of a recurring task, computed as start + n*step (never by chaining steps),
 * clamping to the end of short months — the same rule the database uses (Jan 31 → Feb 28 → Mar 31).
 *
 * v1 note: maths happens in the device's local time zone, which matches task.timezone for a
 * single-device-zone user. If you travel across zones, occurrences may shift until this is
 * switched to Temporal / an Intl-based zone calculation.
 */
export function nthOccurrence(task: Task, n: number): Date {
  const base = new Date(task.start_at!);
  const step = task.repeat_interval;
  switch (task.repeat_freq) {
    case 'daily':
    case 'weekly': {
      const d = new Date(base);
      d.setDate(base.getDate() + n * step * (task.repeat_freq === 'weekly' ? 7 : 1));
      return d;
    }
    case 'monthly':
    case 'yearly': {
      const months = n * step * (task.repeat_freq === 'yearly' ? 12 : 1);
      const total = base.getMonth() + months;
      const year = base.getFullYear() + Math.floor(total / 12);
      const month = ((total % 12) + 12) % 12;
      const day = Math.min(base.getDate(), daysInMonth(year, month));
      return new Date(year, month, day, base.getHours(), base.getMinutes(), base.getSeconds());
    }
    default:
      return base;
  }
}

/** Occurrence start times of `task` that fall in [from, to). One-off tasks return their start if it's in range. */
export function occurrencesBetween(task: Task, from: Date, to: Date): Date[] {
  if (!task.start_at) return [];
  const base = new Date(task.start_at);
  if (!task.repeat_freq) {
    return base >= from && base < to ? [base] : [];
  }
  const until = task.repeat_until ? new Date(task.repeat_until) : null;

  // Jump close to `from` instead of iterating from the beginning of time
  let n = 0;
  if (from > base) {
    const approxStepDays =
      { daily: 1, weekly: 7, monthly: 28, yearly: 365 }[task.repeat_freq] * task.repeat_interval;
    n = Math.max(0, Math.floor((from.getTime() - base.getTime()) / (approxStepDays * DAY_MS)) - 2);
  }

  const out: Date[] = [];
  for (let guard = 0; guard < 2000; guard++, n++) {
    const d = nthOccurrence(task, n);
    if (until && d > until) break;
    if (d >= to) break;
    if (d >= from && onChosenDay(task, d)) out.push(d);
  }
  return out;
}

/** Weekday filter for "Weekdays", "Weekends" and custom days (same rule as the database's next_occurrence). */
function onChosenDay(task: Task, d: Date): boolean {
  return !task.repeat_days?.length || task.repeat_days.includes(d.getDay());
}

export const WEEKDAYS = [1, 2, 3, 4, 5];
export const WEEKEND = [0, 6];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function sameDays(a: readonly number[] | null | undefined, b: readonly number[]): boolean {
  return !!a && a.length === b.length && b.every((x) => a.includes(x));
}

/** "every day", "on weekdays", "on Mon, Wed, Fri", "every 2 weeks" … */
export function describeRepeat(task: Pick<Task, 'repeat_freq' | 'repeat_interval' | 'repeat_days'>): string {
  if (!task.repeat_freq) return '';
  if (task.repeat_freq === 'daily' && task.repeat_days?.length) {
    if (sameDays(task.repeat_days, WEEKDAYS)) return 'on weekdays';
    if (sameDays(task.repeat_days, WEEKEND)) return 'on weekends';
    // Monday-first order
    const order = [1, 2, 3, 4, 5, 6, 0].filter((d) => task.repeat_days!.includes(d));
    return 'on ' + order.map((d) => DAY_SHORT[d]).join(', ');
  }
  const unit = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[task.repeat_freq];
  return task.repeat_interval > 1 ? `every ${task.repeat_interval} ${unit}s` : `every ${unit}`;
}

/** Duration of a task in ms (0 when it has no end). */
export function durationMs(task: Task): number {
  if (!task.start_at || !task.end_at) return 0;
  return new Date(task.end_at).getTime() - new Date(task.start_at).getTime();
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addDays(d: Date, days: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + days);
  return r;
}

/** Local date as yyyy-mm-dd (the value of <input type="date">) */
const pad = (n: number) => String(n).padStart(2, '0');
export const toDateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
