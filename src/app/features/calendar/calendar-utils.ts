import type { TaskInstance } from '../../core/models';
import { addDays, startOfDay } from '../../core/recurrence';

const hm = (iso: string) => {
  const d = new Date(iso);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/**
 * One time label for every view, so Week, Month and Day agree.
 * A multi-day block reads "From 10:00" on its first day, "Until 13:00" on its last, "All day" in between.
 */
export function instanceTimeLabel(i: TaskInstance): string {
  if (i.span && !i.task.all_day && i.start) {
    if (i.span.day === 1) return `From ${hm(i.start)}`;
    if (i.span.day === i.span.of && i.end) return `Until ${hm(i.end)}`;
    return 'All day';
  }
  if (!i.start || i.task.all_day) return 'All day';
  return hm(i.start);
}

/** "2h 30m", "45m", "3h" */
export function formatDuration(minutes: number): string {
  const m = Math.round(minutes);
  const h = Math.floor(m / 60);
  const r = m % 60;
  return `${h ? h + 'h' : ''}${h && r ? ' ' : ''}${r ? r + 'm' : ''}` || '0m';
}

export function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Inclusive list of days from `from` to `to`. */
export function daysBetween(from: Date, to: Date): Date[] {
  const out: Date[] = [];
  for (let d = startOfDay(from); d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export function endOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0);
}

export function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

/** Heat-map step 0–4 from booked minutes; any task at all is at least step 1. */
export function heatLevel(bookedMinutes: number, itemCount: number): number {
  const h = bookedMinutes / 60;
  if (h <= 0) return itemCount ? 1 : 0;
  if (h < 1.5) return 1;
  if (h < 3) return 2;
  if (h < 4.5) return 3;
  return 4;
}
