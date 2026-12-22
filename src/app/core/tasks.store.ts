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

  /** Concrete tasks scheduled on the given day, sorted by time (recurring tasks expanded). */
  instancesOn(day: Date): TaskInstance[] {
    const from = startOfDay(day);
    const to = addDays(from, 1);
    const out: TaskInstance[] = [];
    for (const task of this.activeTasks()) {
      if (task.kind !== 'task' || !task.start_at) continue;
      for (const start of occurrencesBetween(task, from, to)) {
        out.push(this.instance(task, start));
      }
    }
    return out.sort((a, b) => (a.start ?? '').localeCompare(b.start ?? ''));
  }

  /** Tasks with no date at all (the "anytime" bucket). */
  readonly unscheduled = computed(() =>
    this.activeTasks().filter((t) => t.kind === 'task' && !t.start_at),
  );

  /** Total booked minutes for a list of instances. */
  bookedMinutes(instances: TaskInstance[]): number {
    return instances.reduce((sum, i) => sum + durationMs(i.task) / 60_000, 0);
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

  private instance(task: Task, start: Date): TaskInstance {
    const recurring = !!task.repeat_freq;
    const occ = recurring ? this.occurrenceIndex().get(`${task.id}|${start.getTime()}`) : undefined;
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
