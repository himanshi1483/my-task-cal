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

/** A day with this much booked time is drawn completely full. */
export const FULL_DAY_MINUTES = 8 * 60;

/** How booked a day is, 0–1. Items without a duration (all-day, no end time) still show a small corner. */
export function dayFill(bookedMinutes: number, itemCount: number): number {
  if (!itemCount) return 0;
  return Math.min(1, Math.max(0.08, bookedMinutes / FULL_DAY_MINUTES));
}

/**
 * Diagonal fill rising from the bottom-left corner. The gradient stop is corrected so the filled AREA
 * equals `fraction` (a corner triangle's area grows with the square of its height).
 */
export function diagonalFill(fraction: number): string {
  if (fraction <= 0) return 'none';
  const stop = fraction <= 0.5 ? Math.sqrt(fraction / 2) : 1 - Math.sqrt((1 - fraction) / 2);
  const pct = (stop * 100).toFixed(1);
  return `linear-gradient(to top right, var(--heat-2) ${pct}%, transparent ${pct}%)`;
}
