import { computed, effect, inject, Injectable, signal, WritableSignal } from '@angular/core';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { AuthService } from './auth';
import { NewTask, Task, TaskInstance, TaskList, TaskOccurrence } from './models';
import { addDays, durationMs, occurrencesBetween, startOfDay } from './recurrence';
import { SupabaseService } from './supabase';

const deviceTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * Single source of truth for lists, tasks and occurrence overrides.
 * Loads everything for the signed-in user, then keeps it in sync with Supabase Realtime
 * so a change on the phone appears on the desktop (and vice versa) without a refresh.
 */
@Injectable({ providedIn: 'root' })
export class TasksStore {
  private readonly sb = inject(SupabaseService).client;
  private readonly auth = inject(AuthService);
  private channel: RealtimeChannel | null = null;

  readonly lists = signal<TaskList[]>([]);
  readonly tasks = signal<Task[]>([]);
  readonly occurrences = signal<TaskOccurrence[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  /** Ticks every minute so "today" and "up next" stay current. */
  readonly now = signal(new Date());

  readonly activeTasks = computed(() => this.tasks().filter((t) => !t.deleted_at && t.status !== 'archived'));
  readonly ideas = computed(() =>
    this.activeTasks()
      .filter((t) => t.kind === 'idea')
      .sort((a, b) => b.created_at.localeCompare(a.created_at)),
  );
  readonly listsById = computed(() => new Map(this.lists().map((l) => [l.id, l])));

  private readonly occurrenceIndex = computed(() => {
    const m = new Map<string, TaskOccurrence>();
    for (const o of this.occurrences()) m.set(`${o.task_id}|${new Date(o.original_start).getTime()}`, o);
    return m;
  });

  constructor() {
    setInterval(() => this.now.set(new Date()), 60_000);
    effect(() => {
      const user = this.auth.user();
      if (user) void this.load(user.id);
      else this.reset();
    });
  }

  // ---------- Queries ----------

  /**
   * Concrete tasks on the given day, sorted by time (recurring tasks expanded).
   * Multi-day tasks (a trip, a visit) appear on every day they cover, with `span` set.
   */
  instancesOn(day: Date): TaskInstance[] {
    const from = startOfDay(day);
    const to = addDays(from, 1);
    const out: TaskInstance[] = [];
    for (const task of this.activeTasks()) {
      if (task.kind !== 'task' || !task.start_at) continue;
      const len = durationMs(task);
      // look back far enough to catch an occurrence that started earlier and is still running today
      const lookBack = new Date(from.getTime() - Math.max(0, len - 1));
      for (const start of occurrencesBetween(task, lookBack, to)) {
        const inst = this.instance(task, start);
        if (!inst) continue;
        const s = new Date(inst.start!).getTime();
        const e = inst.end ? new Date(inst.end).getTime() : s;
        const overlaps = s < to.getTime() && (e > from.getTime() || (s >= from.getTime() && s < to.getTime()));
        if (!overlaps) continue;
        const span = spanOf(s, e, from);
        if (!span || task.repeat_freq) {
          out.push(span ? { ...inst, span } : inst);
          continue;
        }
        if (this.isDayRemoved(task.id, from)) continue;
        // count only the days that are left: "Day 3 of 4"
        const removed = this.removedDays(task);
        const before = removed.filter((d) => d < from).length;
        out.push({ ...inst, span: { day: span.day - before, of: span.of - removed.length } });
      }
    }
    return out.sort((a, b) => (a.start ?? '').localeCompare(b.start ?? ''));
  }

  private isDayRemoved(taskId: string, day: Date): boolean {
    return this.occurrenceIndex().get(`${taskId}|${startOfDay(day).getTime()}`)?.status === 'archived';
  }

  /** Days taken out of the middle of a one-off multi-day task (stored as archived occurrences keyed by local midnight). */
  removedDays(task: Task): Date[] {
    const range = dayRange(task);
    if (!range || task.repeat_freq) return [];
    return this.occurrences()
      .filter((o) => o.task_id === task.id && o.status === 'archived')
      .map((o) => new Date(o.original_start))
      .filter((d) => d > range.first && d < range.last)
      .sort((a, b) => a.getTime() - b.getTime());
  }

  /** Upcoming tasks marked "count down", soonest first (today and later). */
  readonly countdowns = computed(() => {
    const today = startOfDay(this.now()).getTime();
    return this.activeTasks()
      .filter((t) => t.countdown && t.start_at && t.status !== 'done' && startOfDay(new Date(t.start_at)).getTime() >= today)
      .sort((a, b) => a.start_at!.localeCompare(b.start_at!));
  });

  /**
   * One-off tasks from earlier days that were never ticked off, oldest first.
   * Repeating tasks don't pile up here (a missed daily task would add a row every day).
   * A multi-day task still running today is not overdue — it shows as a banner instead.
   */
  readonly overdue = computed<TaskInstance[]>(() => {
    const today = startOfDay(this.now()).getTime();
    return this.activeTasks()
      .filter((t) => t.kind === 'task' && !!t.start_at && !t.repeat_freq && t.status !== 'done')
      .filter((t) => Date.parse(t.start_at!) < today && (t.end_at ? Date.parse(t.end_at) : Date.parse(t.start_at!)) <= today)
      .sort((a, b) => a.start_at!.localeCompare(b.start_at!))
      .map((task) => ({ task, start: task.start_at, end: task.end_at, occurrenceKey: null, done: false }));
  });

  /** Tasks with no date at all (the "anytime" bucket). */
  readonly unscheduled = computed(() =>
    this.activeTasks().filter((t) => t.kind === 'task' && !t.start_at),
  );

  /** Booked minutes for a list of instances; with `day`, time is clipped to that day (so a 3-day trip isn't 72h). */
  bookedMinutes(instances: TaskInstance[], day?: Date): number {
    const from = day ? startOfDay(day).getTime() : -Infinity;
    const to = day ? addDays(startOfDay(day), 1).getTime() : Infinity;
    return instances.reduce((sum, i) => {
      if (!i.start || !i.end || i.task.all_day) return sum;
      const s = Math.max(new Date(i.start).getTime(), from);
      const e = Math.min(new Date(i.end).getTime(), to);
      return sum + Math.max(0, e - s) / 60_000;
    }, 0);
  }

  // ---------- Commands ----------

  async addTask(input: NewTask): Promise<Task | null> {
    const row = { timezone: deviceTimezone(), ...input };
    const { data, error } = await this.sb.from('tasks').insert(row).select().single();
    if (error) return this.fail(error.message);
    upsertById(this.tasks, data as Task);
    return data as Task;
  }

  /** Quick-add a task on a given day without a time (shows as "All day" on that day). */
  addOnDay(title: string, day: Date): Promise<Task | null> {
    return this.addTask({ title, kind: 'task', start_at: startOfDay(day).toISOString(), all_day: true });
  }

  async updateTask(id: string, patch: Partial<Task>): Promise<void> {
    const prev = this.tasks().find((t) => t.id === id);
    if (prev) upsertById(this.tasks, { ...prev, ...patch }); // optimistic
    const { error } = await this.sb.from('tasks').update(patch).eq('id', id);
    if (error) {
      if (prev) upsertById(this.tasks, prev);
      this.fail(error.message);
    }
  }

  /** Soft delete so other devices receive the removal through Realtime. */
  deleteTask(id: string): Promise<void> {
    return this.updateTask(id, { deleted_at: new Date().toISOString() });
  }

  /** Tick / untick one instance. One-off tasks flip their status; recurring ones record an occurrence. */
  async toggleDone(inst: TaskInstance): Promise<void> {
    const done = !inst.done;
    if (!inst.occurrenceKey) {
      await this.updateTask(inst.task.id, {
        status: done ? 'done' : 'todo',
        completed_at: done ? new Date().toISOString() : null,
      });
      return;
    }
    const userId = this.auth.user()!.id;
    const row: Partial<TaskOccurrence> = {
      task_id: inst.task.id,
      user_id: userId,
      original_start: inst.occurrenceKey,
      status: done ? 'done' : 'todo',
    };
    this.upsertOccurrenceLocal(row as TaskOccurrence);
    const { error } = await this.sb.from('task_occurrences').upsert(row, { onConflict: 'task_id,original_start' });
    if (error) this.fail(error.message);
  }

  /** Remove one occurrence of a recurring task from the series. */
  async skipOccurrence(taskId: string, occurrenceKey: string): Promise<void> {
    const row = { task_id: taskId, user_id: this.auth.user()!.id, original_start: occurrenceKey, status: 'archived' as const };
    this.upsertOccurrenceLocal(row as TaskOccurrence);
    const { error } = await this.sb.from('task_occurrences').upsert(row, { onConflict: 'task_id,original_start' });
    if (error) this.fail(error.message);
  }

  /**
   * Take one day out of a one-off multi-day task. The first or last day shortens the task, so its start,
   * reminders and countdown stay true; a day in the middle leaves a gap that can be restored.
   */
  async removeDay(task: Task, day: Date): Promise<void> {
    const range = dayRange(task);
    const target = startOfDay(day);
    if (!range || task.repeat_freq || target < range.first || target > range.last) return;
    const gone = (d: Date) => d.getTime() === target.getTime() || this.isDayRemoved(task.id, d);
    let { first, last } = range;
    while (first <= last && gone(first)) first = addDays(first, 1);
    while (last >= first && gone(last)) last = addDays(last, -1);
    if (first > last) return this.deleteTask(task.id);
    if (first.getTime() === range.first.getTime() && last.getTime() === range.last.getTime()) {
      return this.skipOccurrence(task.id, target.toISOString());
    }
    return this.updateTask(task.id, trimTo(task, first, last));
  }

  async restoreDay(taskId: string, day: Date): Promise<void> {
    const key = startOfDay(day);
    const prev = this.occurrences();
    this.occurrences.update((all) =>
      all.filter((o) => !(o.task_id === taskId && new Date(o.original_start).getTime() === key.getTime())),
    );
    const { error } = await this.sb.from('task_occurrences').delete().eq('task_id', taskId).eq('original_start', key.toISOString());
    if (error) {
      this.occurrences.set(prev);
      this.fail(error.message);
    }
  }

  /** "Just this one": take one occurrence out of the series and save it as its own one-off task. */
  async detachOccurrence(task: Task, occurrenceKey: string, patch: Partial<Task>): Promise<void> {
    const { id, user_id, created_at, updated_at, completed_at, ...rest } = task;
    void id; void user_id; void created_at; void updated_at; void completed_at;
    const created = await this.addTask({ ...rest, ...patch, title: patch.title ?? task.title, repeat_freq: null, repeat_until: null, repeat_days: null, status: 'todo' });
    if (created) await this.skipOccurrence(task.id, occurrenceKey);
  }

  /** True while a task is being dragged (lets the calendar pause scroll-snapping). */
  readonly dragging = signal(false);

  /**
   * Drag-to-reschedule: put a task on another day, keeping its time of day and length.
   * `day = null` moves it to Unscheduled. A repeating task moves just that occurrence.
   */
  async moveToDay(inst: TaskInstance, day: Date | null): Promise<void> {
    const t = inst.task;
    let patch: Partial<Task>;
    if (!day) {
      patch = { start_at: null, end_at: null, all_day: false, repeat_freq: null, repeat_days: null, remind_minutes_before: [] };
    } else {
      const from = inst.start ? new Date(inst.start) : null;
      const timed = !!from && !t.all_day;
      const start = startOfDay(day);
      if (timed) start.setHours(from!.getHours(), from!.getMinutes(), 0, 0);
      const len = durationMs(t);
      patch = {
        start_at: start.toISOString(),
        end_at: timed && len ? new Date(start.getTime() + len).toISOString() : null,
        all_day: !timed,
      };
    }
    if (inst.occurrenceKey) await this.detachOccurrence(t, inst.occurrenceKey, patch);
    else await this.updateTask(t.id, patch);
  }

  async addList(name: string, color: TaskList['color']): Promise<void> {
    const { data, error } = await this.sb.from('lists').insert({ name, color }).select().single();
    if (error) return void this.fail(error.message);
    upsertById(this.lists, data as TaskList);
  }

  // ---------- Loading & realtime ----------

  private async load(userId: string): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    const [lists, tasks, occ] = await Promise.all([
      this.sb.from('lists').select('*').is('deleted_at', null).order('sort_order'),
      this.sb.from('tasks').select('*').is('deleted_at', null),
      this.sb.from('task_occurrences').select('*'),
    ]);
    const err = lists.error ?? tasks.error ?? occ.error;
    if (err) this.fail(err.message);
    this.lists.set((lists.data ?? []) as TaskList[]);
    this.tasks.set((tasks.data ?? []) as Task[]);
    this.occurrences.set((occ.data ?? []) as TaskOccurrence[]);
    this.loading.set(false);
    this.subscribe(userId);
  }

  private subscribe(userId: string): void {
    this.channel?.unsubscribe();
    const filter = `user_id=eq.${userId}`;
    this.channel = this.sb
      .channel(`mytasks:${userId}`)
      .on('postgres_changes', { event: '*', schema: 'mytasks', table: 'tasks', filter }, (p) =>
        this.applyChange(this.tasks, p.eventType, (p.eventType === 'DELETE' ? p.old : p.new) as Task),
      )
      .on('postgres_changes', { event: '*', schema: 'mytasks', table: 'lists', filter }, (p) =>
        this.applyChange(this.lists, p.eventType, (p.eventType === 'DELETE' ? p.old : p.new) as TaskList),
      )
      .on('postgres_changes', { event: '*', schema: 'mytasks', table: 'task_occurrences', filter }, (p) => {
        if (p.eventType === 'DELETE') {
          const o = p.old as TaskOccurrence;
          this.occurrences.update((all) =>
            all.filter((x) => !(x.task_id === o.task_id && x.original_start === o.original_start)),
          );
        } else {
          this.upsertOccurrenceLocal(p.new as TaskOccurrence);
        }
      })
      .subscribe();
  }

  private applyChange<T extends { id: string; deleted_at: string | null }>(
    sig: WritableSignal<T[]>,
    event: string,
    row: T,
  ): void {
    if (event === 'DELETE' || row.deleted_at) sig.update((all) => all.filter((r) => r.id !== row.id));
    else upsertById(sig, row);
  }

  private upsertOccurrenceLocal(row: TaskOccurrence): void {
    const t = new Date(row.original_start).getTime();
    this.occurrences.update((all) => [
      ...all.filter((x) => !(x.task_id === row.task_id && new Date(x.original_start).getTime() === t)),
      row,
    ]);
  }

  /** null when this occurrence was skipped/detached ("just this one" edits and deletes). */
  private instance(task: Task, start: Date): TaskInstance | null {
    const recurring = !!task.repeat_freq;
    const occ = recurring ? this.occurrenceIndex().get(`${task.id}|${start.getTime()}`) : undefined;
    if (occ?.status === 'archived') return null;
    const len = durationMs(task);
    const s = occ?.start_at ? new Date(occ.start_at) : start;
    return {
      task,
      start: s.toISOString(),
      end: len ? new Date(s.getTime() + len).toISOString() : null,
      occurrenceKey: recurring ? start.toISOString() : null,
      done: recurring ? occ?.status === 'done' : task.status === 'done',
    };
  }

  private reset(): void {
    this.channel?.unsubscribe();
    this.channel = null;
    this.lists.set([]);
    this.tasks.set([]);
    this.occurrences.set([]);
  }

  private fail(message: string): null {
    console.error('[TasksStore]', message);
    this.error.set(message);
    return null;
  }
}

/** Replace-or-append by id; rows marked deleted are dropped. */
function upsertById<T extends { id: string; deleted_at: string | null }>(sig: WritableSignal<T[]>, row: T): void {
  sig.update((all) => {
    const rest = all.filter((r) => r.id !== row.id);
    return row.deleted_at ? rest : [...rest, row];
  });
}

/** First and last calendar day a task covers; null when it has no date or fits in one day. */
export function dayRange(task: Task): { first: Date; last: Date } | null {
  if (!task.start_at || !task.end_at) return null;
  const s = Date.parse(task.start_at);
  const first = startOfDay(new Date(s));
  // the end is exclusive: finishing exactly at midnight doesn't cover the next day
  const last = startOfDay(new Date(Math.max(s, Date.parse(task.end_at) - 1)));
  return first < last ? { first, last } : null;
}

/** New start/end when a multi-day task is shortened to first…last, keeping its clock times. */
function trimTo(task: Task, first: Date, last: Date): Pick<Task, 'start_at' | 'end_at'> {
  if (task.all_day) {
    return { start_at: first.toISOString(), end_at: first < last ? addDays(last, 1).toISOString() : null };
  }
  const range = dayRange(task)!;
  const at = (day: Date, clock: Date) =>
    new Date(day.getFullYear(), day.getMonth(), day.getDate(), clock.getHours(), clock.getMinutes());
  const oldStart = new Date(task.start_at!);
  const oldEnd = new Date(task.end_at!);
  const endsAtMidnight = startOfDay(oldEnd).getTime() === oldEnd.getTime();
  let start = at(first, oldStart);
  let end = endsAtMidnight ? addDays(last, 1) : at(last, oldEnd);
  // overnight tasks (22:00 to 02:00): keep the part that falls on the remaining day
  if (end <= start) {
    if (first.getTime() > range.first.getTime()) start = first;
    else end = addDays(last, 1);
  }
  return { start_at: start.toISOString(), end_at: end.toISOString() };
}

/** For a task running from s to e (ms), which calendar day `day` is of how many — null if it fits in one day. */
function spanOf(s: number, e: number, day: Date): { day: number; of: number } | null {
  const first = startOfDay(new Date(s)).getTime();
  // end is exclusive: a task ending exactly at midnight doesn't cover the next day
  const last = startOfDay(new Date(Math.max(s, e - 1))).getTime();
  if (first === last) return null;
  const dayMs = (t: number) => Math.round(t / 86_400_000);
  return { day: dayMs(startOfDay(day).getTime() - first) + 1, of: dayMs(last - first) + 1 };
}
