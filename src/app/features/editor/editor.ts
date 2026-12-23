import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { RepeatFreq, Task, TaskKind } from '../../core/models';
import { describeRepeat, sameDays, toDateInput, WEEKDAYS, WEEKEND } from '../../core/recurrence';
import { dayRange, TasksStore } from '../../core/tasks.store';

const pad = (n: number) => String(n).padStart(2, '0');
const toTimeInput = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

const REMINDERS = [
  { label: 'At start', minutes: 0 },
  { label: '15 min before', minutes: 15 },
  { label: '1 hour before', minutes: 60 },
  { label: '1 day before', minutes: 1440 },
];
type RepeatChoice = 'never' | 'daily' | 'weekdays' | 'weekends' | 'custom' | 'weekly' | 'monthly' | 'yearly';
const REPEATS: { label: string; id: RepeatChoice }[] = [
  { label: 'Never', id: 'never' },
  { label: 'Daily', id: 'daily' },
  { label: 'Weekdays', id: 'weekdays' },
  { label: 'Weekends', id: 'weekends' },
  { label: 'Pick days', id: 'custom' },
  { label: 'Weekly', id: 'weekly' },
  { label: 'Monthly', id: 'monthly' },
  { label: 'Yearly', id: 'yearly' },
];
/** Monday-first day pickers: [label, JS day number] */
const DAY_PICKS: [string, number][] = [['M', 1], ['T', 2], ['W', 3], ['T', 4], ['F', 5], ['S', 6], ['S', 0]];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const PRIORITIES = ['None', 'Low', 'Medium', 'High'];

/** Create / edit a task or idea. Route: /task/new or /task/:id (bound via withComponentInputBinding). */
@Component({
  selector: 'app-editor',
  imports: [DatePipe],
  template: `
    <form class="page" (submit)="$event.preventDefault(); save()">
      <section class="hero head">
        <div class="bar">
          <button type="button" class="link" (click)="close()">Cancel</button>
          <div class="seg" role="tablist" aria-label="Type">
            <button type="button" role="tab" [attr.aria-selected]="kind() === 'task'" (click)="kind.set('task')">Task</button>
            <button type="button" role="tab" [attr.aria-selected]="kind() === 'idea'" (click)="kind.set('idea')">Idea</button>
          </div>
          <button type="submit" class="btn hero-btn" [disabled]="!title().trim() || saving()">Save</button>
        </div>
        <label for="title" class="sr-only">Title</label>
        <input id="title" class="title display" type="text" placeholder="What needs doing?" autocomplete="off"
          [value]="title()" (input)="title.set($any($event.target).value)" />
        @if (kind() === 'task') {
          <div class="when">
            <label class="sr-only" for="date">Date</label>
            <input id="date" type="date" [value]="date()" (input)="setDate($any($event.target).value)" />
            @if (date() && !allDay()) {
              <label class="sr-only" for="start">Start time</label>
              <input id="start" type="time" [value]="startTime()" (input)="startTime.set($any($event.target).value)" />
              <span aria-hidden="true">→</span>
              <label class="sr-only" for="end">End time</label>
              <input id="end" type="time" [value]="endTime()" (input)="endTime.set($any($event.target).value)" />
            }
            @if (date()) {
              <button type="button" class="toggle" role="switch" [attr.aria-checked]="allDay()" (click)="allDay.set(!allDay())">All day</button>
              <button type="button" class="toggle" role="switch" [attr.aria-checked]="showMultiDay()" (click)="toggleMultiDay()">Multi-day</button>
              <button type="button" class="toggle" (click)="date.set('')">No date</button>
            }
          </div>
          @if (date() && showMultiDay()) {
            <div class="when">
              <label for="end-date" class="until">Ends</label>
              <input id="end-date" type="date" [min]="date()" [value]="endDate() || date()" (input)="endDate.set($any($event.target).value)" />
              @if (multiDay()) { <span class="days-pill">{{ dayCount() }} days</span> }
            </div>
            @if (looksLikeDaily()) {
              <div class="suggest" role="note">
                <p>This is <b>one block</b> from {{ date() | date: 'EEE d MMM' }} {{ startTime() }} to {{ endDate() | date: 'EEE d MMM' }} {{ endTime() }}, so every day in between is fully booked.</p>
                <button type="button" class="btn hero-btn sm" (click)="makeDaily()">Make it {{ startTime() }}–{{ endTime() }} every day instead</button>
              </div>
            }
          }
        } @else {
          <p class="hint">Ideas have no date. Give it one later and it becomes a task.</p>
        }
      </section>

      <section class="card panel">
        <label for="notes" class="label">Notes</label>
        <textarea id="notes" rows="3" [value]="notes()" (input)="notes.set($any($event.target).value)"></textarea>
      </section>

      <section class="card panel">
        <span class="label">List</span>
        <div class="chips">
          <button type="button" class="chip" [attr.aria-pressed]="!listId()" (click)="listId.set(null)">None</button>
          @for (l of store.lists(); track l.id) {
            <button type="button" class="chip" [attr.aria-pressed]="listId() === l.id" (click)="listId.set(l.id)">
              <span class="dot" [style.background]="'var(--' + (l.color ?? 'personal') + ')'"></span>{{ l.name }}
            </button>
          }
        </div>
        @if (!store.lists().length) { <p class="hint-muted">Create lists in Settings.</p> }
      </section>

      @if (kind() === 'task' && date()) {
        <section class="card panel">
          <span class="label">Repeat</span>
          <div class="chips">
            @for (r of repeats; track r.label) {
              <button type="button" class="chip" [attr.aria-pressed]="repeatChoice() === r.id" (click)="pickRepeat(r.id)">{{ r.label }}</button>
            }
          </div>
          @if (repeatChoice() === 'custom') {
            <div class="days" role="group" aria-label="Repeat on these days">
              @for (d of dayPicks; track $index) {
                <button type="button" class="day" [attr.aria-pressed]="repeatDays()?.includes(d[1])" [attr.aria-label]="dayNames[d[1]]"
                  (click)="toggleDay(d[1])">{{ d[0] }}</button>
              }
            </div>
          }
          @if (repeat()) { <p class="hint-muted">Repeats {{ repeatSummary() }}.</p> }
          @if (repeat()) {
            <div class="repeat-until">
              <label for="repeat-until">Until</label>
              <input id="repeat-until" type="date" [min]="date()" [value]="repeatUntil()" (input)="repeatUntil.set($any($event.target).value)" />
              @if (repeatUntil()) {
                <button type="button" class="linkish" (click)="repeatUntil.set('')">Clear</button>
              } @else {
                <span class="hint-muted">No end date</span>
              }
            </div>
          }
        </section>
        <section class="card panel">
          <span class="label">Countdown</span>
          <button type="button" class="chip" role="switch" [attr.aria-checked]="countdown()" [attr.aria-pressed]="countdown()"
            (click)="countdown.set(!countdown())">Show “days to go” on Today</button>
        </section>
        <section class="card panel">
          <span class="label">Remind me <small>phone + desktop</small></span>
          <div class="chips">
            @for (r of reminders; track r.minutes) {
              <button type="button" class="chip" [attr.aria-pressed]="remind().includes(r.minutes)" (click)="toggleReminder(r.minutes)">{{ r.label }}</button>
            }
          </div>
        </section>
      }

      <section class="card panel">
        <span class="label">Priority</span>
        <div class="grid4">
          @for (p of priorities; track p; let i = $index) {
            <button type="button" class="chip" [attr.aria-pressed]="priority() === i" (click)="priority.set(i)">{{ p }}</button>
          }
        </div>
      </section>

      @if (removedDays().length) {
        <section class="card panel">
          <span class="label">Removed days</span>
          <div class="chips">
            @for (d of removedDays(); track d.getTime()) {
              <button type="button" class="chip" [attr.aria-label]="'Restore ' + (d | date: 'EEE d MMM')"
                (click)="store.restoreDay(existing()!.id, d)">{{ d | date: 'EEE d MMM' }} · Restore</button>
            }
          </div>
        </section>
      }

      @if (existing()) {
        <button type="button" class="btn ghost danger" (click)="remove()">Delete</button>
      }
    </form>

    @if (askDay()) {
      <div class="scrim" (click)="askDay.set(false)"></div>
      <section class="sheet card" role="dialog" aria-modal="true" aria-labelledby="day-h">
        <h2 id="day-h" class="display">Delete…</h2>
        <label for="del-day" class="hint-muted">Which day?</label>
        <input id="del-day" class="del-day" type="date" [min]="span()!.min" [max]="span()!.max" [value]="deleteDay()"
          (input)="deleteDay.set($any($event.target).value)" />
        <button type="button" class="btn primary" [disabled]="!deleteDayOk()" (click)="removeOneDay()">
          {{ deleteDayOk() ? 'Just ' + (deleteDay() | date: 'EEE d MMM') : 'Pick a day in this task' }}
        </button>
        <button type="button" class="btn ghost danger" (click)="removeAll()">The whole task</button>
        <button type="button" class="btn ghost link-btn" (click)="askDay.set(false)">Cancel</button>
      </section>
    }

    @if (askScope(); as action) {
      <div class="scrim" (click)="askScope.set(null)"></div>
      <section class="sheet card" role="dialog" aria-modal="true" aria-labelledby="scope-h">
        <h2 id="scope-h" class="display">{{ action === 'save' ? 'Save changes to' : 'Delete' }}…</h2>
        <p class="hint-muted">This task repeats {{ repeatLabel() }}.</p>
        <button type="button" class="btn primary" (click)="confirm('one')" autofocus>Just this one ({{ occDateLabel() }})</button>
        <button type="button" class="btn ghost" (click)="confirm('all')">All in the series</button>
        <button type="button" class="btn ghost link-btn" (click)="askScope.set(null)">Cancel</button>
      </section>
    }
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    .page { padding: 16px; display: flex; flex-direction: column; gap: 12px; }
    .head { padding: 12px 18px 20px; display: flex; flex-direction: column; gap: 14px; }
    .bar { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .link { border: none; background: none; min-height: var(--tap); opacity: 0.85; }
    .seg { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 4px; border-radius: 14px; background: var(--hero-soft); width: 150px; }
    .seg button { min-height: 36px; border: none; border-radius: 10px; background: transparent; font-weight: 400; }
    .seg button[aria-selected='true'] { background: var(--hero-time); color: var(--hero); font-weight: 500; }
    .title { border: none; outline: none; background: transparent; font-size: 30px; font-weight: 500; width: 100%; padding: 0; }
    .title::placeholder { color: inherit; opacity: 0.5; }
    .when { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .when input, .toggle {
      min-height: 40px; padding: 0 12px; border-radius: 20px; border: none; background: var(--hero-soft);
      font-weight: 500; color-scheme: dark;
    }
    .toggle[aria-checked='true'] { background: var(--hero-time); color: var(--hero); }
    .hint { margin: 0; font-size: 14px; opacity: 0.85; }
    .until { font-size: 14px; font-weight: 500; opacity: 0.85; }
    .suggest { margin-top: 12px; padding: 12px 14px; border-radius: 18px; background: var(--hero-soft); display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
    .suggest p { margin: 0; font-size: 14px; line-height: 1.4; }
    .suggest b { font-weight: 500; color: var(--hero-time); }
    .sm { min-height: 40px; padding: 0 16px; font-size: 14px; }
    .days { display: flex; gap: 6px; margin-top: 12px; }
    .day {
      width: 40px; height: 40px; border-radius: 20px; border: 1px solid var(--border); background: var(--surface);
      font-size: 14px; font-weight: 500; color: var(--text); padding: 0;
    }
    .day[aria-pressed='true'] { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
    .repeat-until { display: flex; align-items: center; gap: 10px; margin-top: 12px; flex-wrap: wrap; }
    .repeat-until label { font-size: 14px; font-weight: 500; color: var(--muted); }
    .repeat-until input { min-height: 44px; padding: 0 12px; border-radius: 14px; border: 1px solid var(--border); background: var(--surface); color: var(--text); font: inherit; }
    .linkish { border: none; background: none; padding: 0 4px; min-height: 40px; color: var(--accent); font-weight: 500; font-size: 14px; }
    .days-pill { padding: 6px 12px; border-radius: 14px; font-size: 13px; font-weight: 500; background: var(--hero-time); color: var(--hero); }
    .panel { border-radius: var(--radius-panel); padding: 16px; display: flex; flex-direction: column; gap: 10px; }
    .label { font-family: var(--font-display); font-size: 16px; font-weight: 500; }
    .label small { font-family: var(--font-body); font-weight: 400; color: var(--muted); margin-left: 6px; }
    textarea { border: none; outline: none; resize: vertical; background: transparent; font-size: 15px; line-height: 1.5; }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; }
    .grid4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
    .grid4 .chip { justify-content: center; padding: 0; }
    .dot { width: 8px; height: 8px; border-radius: 4px; }
    .hint-muted { margin: 0; font-size: 13px; color: var(--muted); }
    .danger { color: var(--time); align-self: flex-start; }
    .scrim { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.4); z-index: 20; }
    .sheet {
      position: fixed; left: 50%; bottom: calc(16px + env(safe-area-inset-bottom)); transform: translateX(-50%);
      width: min(440px, calc(100% - 32px)); z-index: 21; border-radius: var(--radius-card); padding: 20px;
      display: flex; flex-direction: column; gap: 10px; box-shadow: 0 10px 40px rgba(0, 0, 0, 0.25);
    }
    .del-day { min-height: 48px; padding: 0 14px; border-radius: 14px; border: 1px solid var(--border); background: var(--surface); color: var(--text); font: inherit; font-size: 16px; }
    .sheet h2 { font-size: 20px; font-weight: 500; }
    .link-btn { border: none; background: transparent; }
  `,
})
export class Editor {
  /** Route param: 'new' or a task id */
  readonly id = input<string>('new');
  /** Query param: which occurrence of a repeating task was opened (ISO start) */
  readonly occ = input<string | undefined>(undefined);

  /** Query param: which day of a multi-day task was opened (yyyy-mm-dd) */
  readonly day = input<string | undefined>(undefined);

  protected readonly store = inject(TasksStore);
  private readonly router = inject(Router);

  protected readonly reminders = REMINDERS;
  protected readonly repeats = REPEATS;
  protected readonly dayPicks = DAY_PICKS;
  protected readonly dayNames = DAY_NAMES;
  protected readonly priorities = PRIORITIES;

  protected readonly existing = computed(() => this.store.tasks().find((t) => t.id === this.id()) ?? null);
  protected readonly kind = signal<TaskKind>('task');
  protected readonly title = signal('');
  protected readonly notes = signal('');
  protected readonly date = signal(toDateInput(new Date()));
  protected readonly startTime = signal('');
  protected readonly endTime = signal('');
  protected readonly allDay = signal(false);
  /** Last day for multi-day items (inclusive); '' = same day as start */
  protected readonly endDate = signal('');
  protected readonly countdown = signal(false);
  protected readonly multiDay = computed(() => !!this.date() && !!this.endDate() && this.endDate() > this.date());
  protected readonly dayCount = computed(() =>
    this.multiDay() ? Math.round((new Date(this.endDate()).getTime() - new Date(this.date()).getTime()) / 86_400_000) + 1 : 1,
  );
  protected readonly listId = signal<string | null>(null);
  protected readonly repeat = signal<RepeatFreq | null>(null);
  /** Days a daily repeat happens on (0 = Sun … 6 = Sat); null = every day */
  protected readonly repeatDays = signal<number[] | null>(null);
  /** "Pick days" stays selected even if the picked days happen to equal Mon–Fri */
  private readonly customDays = signal(false);
  protected readonly repeatChoice = computed<RepeatChoice>(() => {
    const f = this.repeat();
    if (!f) return 'never';
    if (f !== 'daily') return f;
    const days = this.repeatDays();
    if (!days?.length) return 'daily';
    if (this.customDays()) return 'custom';
    if (sameDays(days, WEEKDAYS)) return 'weekdays';
    if (sameDays(days, WEEKEND)) return 'weekends';
    return 'custom';
  });
  protected readonly repeatSummary = computed(() =>
    describeRepeat({ repeat_freq: this.repeat(), repeat_interval: 1, repeat_days: this.repeatDays() }),
  );
  /** Last day a repeating task happens (inclusive); '' = repeats forever */
  protected readonly repeatUntil = signal('');
  /** The multi-day "Ends" date is hidden until asked for, so it isn't mistaken for "repeat until" */
  protected readonly showMultiDay = signal(false);
  /** A timed block spanning several days usually means "same time every day" */
  protected readonly looksLikeDaily = computed(
    () => this.multiDay() && !this.allDay() && !!this.startTime() && !!this.endTime() && this.endTime() > this.startTime() && !this.repeat(),
  );
  protected readonly remind = signal<number[]>([]);
  protected readonly priority = signal(0);
  protected readonly saving = signal(false);
  protected readonly askScope = signal<'save' | 'delete' | null>(null);
  /** Delete sheet for a one-off multi-day task: one day or everything */
  protected readonly askDay = signal(false);
  protected readonly deleteDay = signal('');
  /** Saved first/last day of a one-off multi-day task, as date-input values */
  protected readonly span = computed(() => {
    const t = this.existing();
    const r = t && !t.repeat_freq ? dayRange(t) : null;
    return r ? { min: toDateInput(r.first), max: toDateInput(r.last) } : null;
  });
  protected readonly removedDays = computed(() => (this.existing() ? this.store.removedDays(this.existing()!) : []));
  protected readonly deleteDayOk = computed(() => {
    const d = this.deleteDay();
    const s = this.span();
    return !!s && !!d && d >= s.min && d <= s.max && !this.removedDays().some((x) => toDateInput(x) === d);
  });
  /** Editing one occurrence of a repeating task */
  private readonly occurrence = computed(() => (this.existing()?.repeat_freq && this.occ() ? this.occ()! : null));
  protected readonly occDateLabel = computed(() =>
    this.occurrence() ? new Date(this.occurrence()!).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) : '',
  );
  protected readonly repeatLabel = computed(() => {
    const t = this.existing();
    return t ? describeRepeat(t) : '';
  });
  private loadedFor: string | null = null;

  constructor() {
    // Fill the form once the task is available (it may arrive after the store loads)
    effect(() => {
      const t = this.existing();
      if (!t || this.loadedFor === t.id) return;
      this.loadedFor = t.id;
      this.kind.set(t.kind);
      this.title.set(t.title);
      this.notes.set(t.notes ?? '');
      // A repeating task opened from a specific day shows that day's date (same times)
      const occ = t.repeat_freq && this.occ() ? new Date(this.occ()!) : null;
      const s = occ ?? (t.start_at ? new Date(t.start_at) : null);
      const len = t.start_at && t.end_at ? new Date(t.end_at).getTime() - new Date(t.start_at).getTime() : null;
      const e = s && len !== null ? new Date(s.getTime() + len) : null;
      this.date.set(s ? toDateInput(s) : '');
      this.startTime.set(s && !t.all_day ? toTimeInput(s) : '');
      this.endTime.set(e && !t.all_day ? toTimeInput(e) : '');
      this.allDay.set(t.all_day);
      this.countdown.set(!!t.countdown);
      // all-day ends are exclusive (midnight after the last day)
      const lastDay = e ? (t.all_day ? new Date(e.getTime() - 1) : e) : null;
      this.endDate.set(lastDay && s && toDateInput(lastDay) > toDateInput(s) ? toDateInput(lastDay) : '');
      this.listId.set(t.list_id);
      this.repeat.set(t.repeat_freq);
      this.repeatDays.set(t.repeat_days?.length ? [...t.repeat_days] : null);
      this.customDays.set(!!t.repeat_days?.length && !sameDays(t.repeat_days, WEEKDAYS) && !sameDays(t.repeat_days, WEEKEND));
      this.repeatUntil.set(t.repeat_until ? toDateInput(new Date(t.repeat_until)) : '');
      this.showMultiDay.set(!!this.endDate());
      this.remind.set([...t.remind_minutes_before]);
      this.priority.set(t.priority);
    });
  }

  protected pickRepeat(id: RepeatChoice): void {
    this.customDays.set(id === 'custom');
    switch (id) {
      case 'never': this.repeat.set(null); this.repeatDays.set(null); break;
      case 'weekdays': this.repeat.set('daily'); this.repeatDays.set([...WEEKDAYS]); break;
      case 'weekends': this.repeat.set('daily'); this.repeatDays.set([...WEEKEND]); break;
      case 'custom': {
        this.repeat.set('daily');
        // start from the current choice, or the task's own weekday
        const start = this.date() ? new Date(`${this.date()}T12:00`).getDay() : 1;
        this.repeatDays.set(this.repeatDays()?.length ? [...this.repeatDays()!] : [start]);
        break;
      }
      default: this.repeat.set(id); this.repeatDays.set(null);
    }
  }

  protected toggleDay(day: number): void {
    const cur = this.repeatDays() ?? [];
    if (cur.includes(day)) {
      if (cur.length > 1) this.repeatDays.set(cur.filter((d) => d !== day)); // keep at least one day
    } else {
      this.repeatDays.set([...cur, day].sort());
    }
  }

  protected toggleMultiDay(): void {
    const on = !this.showMultiDay();
    this.showMultiDay.set(on);
    if (!on) this.endDate.set('');
  }

  /** Turn an accidental multi-day block into a daily repeat ending on that last day. */
  protected makeDaily(): void {
    this.repeat.set('daily');
    this.repeatDays.set(null);
    this.customDays.set(false);
    this.repeatUntil.set(this.endDate());
    this.endDate.set('');
    this.showMultiDay.set(false);
  }

  protected setDate(v: string): void {
    this.date.set(v);
    if (this.endDate() && this.endDate() < v) this.endDate.set(v);
  }

  protected toggleReminder(m: number): void {
    this.remind.update((r) => (r.includes(m) ? r.filter((x) => x !== m) : [...r, m].sort((a, b) => a - b)));
  }

  private buildPatch(): Partial<Task> {
    const isTask = this.kind() === 'task';
    const hasDate = isTask && !!this.date();
    let start: Date | null = null;
    let end: Date | null = null;
    if (hasDate) {
      const lastDay = this.multiDay() ? this.endDate() : this.date();
      if (this.allDay() || !this.startTime()) {
        start = new Date(`${this.date()}T00:00`);
        // all-day: end is exclusive midnight after the last day (only stored when it spans days)
        if (this.multiDay()) {
          end = new Date(`${lastDay}T00:00`);
          end.setDate(end.getDate() + 1);
        }
      } else {
        start = new Date(`${this.date()}T${this.startTime()}`);
        if (this.endTime()) {
          end = new Date(`${lastDay}T${this.endTime()}`);
          if (end < start) end = new Date(end.getTime() + 86_400_000); // ends after midnight
        } else if (this.multiDay()) {
          end = new Date(`${lastDay}T23:59`);
        }
      }
    }
    return {
      kind: this.kind(),
      title: this.title().trim(),
      notes: this.notes().trim() || null,
      list_id: this.listId(),
      start_at: start?.toISOString() ?? null,
      end_at: end?.toISOString() ?? null,
      all_day: hasDate && (this.allDay() || !this.startTime()),
      countdown: hasDate && this.countdown(),
      repeat_freq: hasDate ? this.repeat() : null,
      repeat_days: hasDate && this.repeat() === 'daily' && this.repeatDays()?.length ? [...this.repeatDays()!].sort() : null,
      // inclusive: the series runs through the end of the chosen day
      repeat_until: hasDate && this.repeat() && this.repeatUntil() ? new Date(`${this.repeatUntil()}T23:59:59`).toISOString() : null,
      remind_minutes_before: hasDate ? this.remind() : [],
      priority: this.priority() as Task['priority'],
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    };
  }

  protected async save(): Promise<void> {
    if (!this.title().trim()) return;
    if (this.occurrence()) return this.askScope.set('save');
    await this.persist('all');
  }

  protected async remove(): Promise<void> {
    const t = this.existing();
    if (!t) return;
    if (this.occurrence()) return this.askScope.set('delete');
    const s = this.span();
    if (s) {
      const d = this.day();
      this.deleteDay.set(d && d >= s.min && d <= s.max ? d : s.min);
      return this.askDay.set(true);
    }
    await this.removeAll();
  }

  protected async removeAll(): Promise<void> {
    await this.store.deleteTask(this.existing()!.id);
    this.close();
  }

  protected async removeOneDay(): Promise<void> {
    if (!this.deleteDayOk()) return;
    await this.store.removeDay(this.existing()!, new Date(`${this.deleteDay()}T00:00`));
    this.close();
  }

  protected async confirm(scope: 'one' | 'all'): Promise<void> {
    const action = this.askScope();
    this.askScope.set(null);
    const t = this.existing();
    if (!t) return;
    if (action === 'delete') {
      if (scope === 'one') await this.store.skipOccurrence(t.id, this.occurrence()!);
      else await this.store.deleteTask(t.id);
      this.close();
    } else {
      await this.persist(scope);
    }
  }

  private async persist(scope: 'one' | 'all'): Promise<void> {
    this.saving.set(true);
    const patch = this.buildPatch();
    const t = this.existing();
    const occ = this.occurrence();
    if (t && occ && scope === 'one') {
      await this.store.detachOccurrence(t, occ, { ...patch, repeat_freq: null, repeat_days: null, remind_minutes_before: patch.remind_minutes_before });
    } else if (t && occ && scope === 'all' && t.start_at && patch.start_at) {
      // Edited from one day: move the whole series by the same amount the user moved this day
      const delta = new Date(patch.start_at).getTime() - new Date(occ).getTime();
      const start = new Date(new Date(t.start_at).getTime() + delta);
      const len = patch.end_at ? new Date(patch.end_at).getTime() - new Date(patch.start_at).getTime() : null;
      await this.store.updateTask(t.id, {
        ...patch,
        start_at: start.toISOString(),
        end_at: len !== null ? new Date(start.getTime() + len).toISOString() : null,
      });
    } else if (t) {
      await this.store.updateTask(t.id, patch);
    } else {
      await this.store.addTask({ ...patch, title: patch.title! });
    }
    this.saving.set(false);
    this.close();
  }

  protected close(): void {
    if (history.length > 1) history.back();
    else void this.router.navigate(['/today']);
  }
}
