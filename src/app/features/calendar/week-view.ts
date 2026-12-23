import { Component, computed, inject, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TaskInstance } from '../../core/models';
import { addDays, startOfDay } from '../../core/recurrence';
import { TasksStore } from '../../core/tasks.store';
import { instanceTimeLabel, sameDay } from './calendar-utils';

interface WeekDay {
  date: Date;
  items: TaskInstance[];
  isToday: boolean;
  isPast: boolean;
  /** Multi-day items covering this day, e.g. 'All day · Trip' (so it never reads as Free) */
  covering: string[];
}

interface Banner {
  item: TaskInstance;
  colStart: number; // 1-based grid column
  colEnd: number; // exclusive
  lane: number; // 1-based row inside the banner area
  rangeLabel: string;
}

/** Week at a glance: 7 columns on desktop (past days faded, today raised), stacked days on phones.
 *  Multi-day items run across the days they cover as banners. */
@Component({
  selector: 'app-week-view',
  imports: [DatePipe],
  template: `
    <div class="week" [style.--lanes]="laneCount()">
      @for (d of days(); track d.date.getTime(); let c = $index) {
        <button type="button" class="head" [class.today]="d.isToday" [class.past]="d.isPast" [style.grid-column]="c + 1"
          (click)="openDay.emit(d.date)" [attr.aria-label]="(d.date | date: 'EEEE d MMMM') + ', open day'">
          <span class="dow">{{ d.date | date: 'EEE' }}</span>
          <span class="num display">{{ d.date | date: 'd' }}</span>
        </button>
      }

      @for (b of banners(); track b.item.task.id + (b.item.occurrenceKey ?? '') + b.colStart) {
        <button type="button" class="banner" [class]="'banner ' + colorOf(b.item)"
          [style.grid-column]="b.colStart + ' / ' + b.colEnd" [style.grid-row]="b.lane + 1"
          (click)="openTask.emit(b.item)" [attr.aria-label]="b.item.task.title + ', ' + b.rangeLabel">
          <span class="bt">{{ b.item.task.title }}</span>
          <span class="br">{{ b.rangeLabel }}</span>
        </button>
      }

      @for (d of days(); track d.date.getTime(); let c = $index) {
        <div class="col" [class.today]="d.isToday" [class.past]="d.isPast" [style.grid-column]="c + 1">
          <span class="row-date">
            <span class="dow">{{ d.date | date: 'EEE' }}</span>
            <span class="num display">{{ d.date | date: 'd' }}</span>
          </span>
          <span class="chips">
            @for (i of d.items; track i.task.id + (i.occurrenceKey ?? '')) {
              <button type="button" class="chip-t" [class]="'chip-t ' + colorOf(i)" [class.done]="i.done" (click)="openTask.emit(i)">
                <span class="ct">{{ timeLabel(i) }}</span>
                <span class="cn">{{ i.task.title }}</span>
              </button>
            } @empty {
              @if (d.covering.length) {
                <!-- covered by a multi-day banner: not free -->
                <span class="free busy">{{ d.covering.join(' · ') }}</span>
              } @else {
                <span class="free">Free</span>
              }
            }
          </span>
        </div>
      }
    </div>
  `,
  styles: `
    :host { display: block; }
    /* ---------- Phone: stacked days ---------- */
    .week { display: flex; flex-direction: column; gap: 8px; }
    .head { display: none; }
    .banner {
      border: none; border-radius: 10px; padding: 8px 12px; display: flex; justify-content: space-between; gap: 10px;
      align-items: center; text-align: left; font-size: 14px; font-weight: 500; min-height: 40px;
    }
    .bt { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .br { flex-shrink: 0; font-size: 12px; font-weight: 400; opacity: 0.85; }
    .col {
      display: flex; gap: 14px; align-items: flex-start; padding: 12px 14px; border-radius: 18px;
      background: var(--surface); border: 1px solid var(--border);
    }
    .col.today { border: 2px solid var(--accent); }
    .col.past { opacity: 0.55; }
    .row-date { width: 44px; flex-shrink: 0; display: flex; flex-direction: column; }
    .dow { font-size: 12px; font-weight: 500; letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); }
    .num { font-size: 24px; font-weight: 500; line-height: 1.1; }
    .today .num { color: var(--accent); }
    .chips { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
    .chip-t {
      border: none; border-radius: 10px; padding: 6px 10px; display: flex; gap: 8px; align-items: baseline;
      text-align: left; font-size: 14px; min-height: 36px;
    }
    .chip-t.done { opacity: 0.55; text-decoration: line-through; }
    .ct { flex-shrink: 0; font-size: 12px; font-weight: 500; font-variant-numeric: tabular-nums; }
    .cn { flex: 1; min-width: 0; font-weight: 400; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .free { font-size: 13px; color: var(--muted); padding-top: 8px; }
    .busy { color: var(--text); font-weight: 500; }
    .work { background: var(--work-bg); color: var(--work-fg); }
    .home { background: var(--home-bg); color: var(--home-fg); }
    .health { background: var(--health-bg); color: var(--health-fg); }
    .personal { background: var(--personal-bg); color: var(--personal-fg); }
    .none { background: var(--track); color: var(--text); }

    /* ---------- Desktop: 7 columns, banners span days ---------- */
    @media (min-width: 900px) {
      .week {
        display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); column-gap: 10px; row-gap: 6px;
        grid-template-rows: auto repeat(var(--lanes), auto) 1fr; min-height: 100%;
      }
      .head {
        display: flex; flex-direction: column; align-items: flex-start; grid-row: 1; border: none; background: transparent;
        padding: 4px 6px 6px; border-radius: 12px; color: var(--text);
      }
      .head.past { opacity: 0.5; }
      .head.today .num {
        background: var(--accent); color: var(--on-accent); border-radius: 18px; padding: 0 10px; margin-left: -4px;
      }
      .banner { margin: 0 2px; }
      .col {
        grid-row: calc(var(--lanes) + 2); flex-direction: column; gap: 0; padding: 8px; min-height: 360px; align-self: stretch;
      }
      .col.today { box-shadow: 0 8px 24px rgba(0, 0, 0, 0.08); }
      .row-date { display: none; }
      .chips { width: 100%; }
      .chip-t { flex-direction: column; gap: 0; align-items: flex-start; }
      .cn { width: 100%; white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
      .free { padding: 6px 4px; }
    }
  `,
})
export class WeekView {
  /** Monday of the week to show */
  readonly weekStart = input.required<Date>();
  readonly openTask = output<TaskInstance>();
  readonly openDay = output<Date>();

  private readonly store = inject(TasksStore);

  protected readonly days = computed<WeekDay[]>(() => {
    const today = startOfDay(this.store.now());
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(startOfDay(this.weekStart()), i);
      return {
        date,
        items: this.store.instancesOn(date).filter((x) => !x.span),
        covering: this.store.instancesOn(date).filter((x) => x.span).map((x) => `${instanceTimeLabel(x)} · ${x.task.title}`),
        isToday: sameDay(date, today),
        isPast: date < today,
      };
    });
  });

  /** Multi-day items in this week, each placed once across the columns it covers, stacked into lanes. */
  protected readonly banners = computed<Banner[]>(() => {
    // one banner per unbroken run of days (a removed day splits it)
    const runs: { key: string; item: TaskInstance; first: number; last: number }[] = [];
    for (let c = 0; c < 7; c++) {
      const date = addDays(startOfDay(this.weekStart()), c);
      for (const i of this.store.instancesOn(date)) {
        if (!i.span) continue;
        const key = i.task.id + (i.occurrenceKey ?? '');
        const hit = runs.find((r) => r.key === key && r.last === c - 1);
        if (hit) hit.last = c;
        else runs.push({ key, item: i, first: c, last: c });
      }
    }
    const placed: Banner[] = [];
    const laneEnds: number[] = [];
    for (const { item, first, last } of runs.sort((a, b) => a.first - b.first)) {
      let lane = laneEnds.findIndex((end) => end < first);
      if (lane === -1) lane = laneEnds.push(last) - 1;
      else laneEnds[lane] = last;
      placed.push({ item, colStart: first + 1, colEnd: last + 2, lane: lane + 1, rangeLabel: this.rangeLabel(item, addDays(startOfDay(this.weekStart()), first)) });
    }
    return placed;
  });

  protected readonly laneCount = computed(() => Math.max(0, ...this.banners().map((b) => b.lane)));

  /** Dates of the unbroken run containing `from` (removed days split a task into runs). */
  private rangeLabel(i: TaskInstance, from: Date): string {
    const removed = this.store.removedDays(i.task);
    const before = removed.filter((d) => d < from).at(-1);
    const after = removed.find((d) => d > from);
    const s = before ? addDays(before, 1) : new Date(i.start!);
    const e = after ? addDays(after, -1) : i.end ? new Date(new Date(i.end).getTime() - (i.task.all_day ? 1 : 0)) : s;
    const fmt = (d: Date) => `${d.getDate()} ${d.toLocaleDateString(undefined, { month: 'short' })}`;
    return fmt(s) === fmt(e) ? fmt(s) : `${fmt(s)} – ${fmt(e)}`;
  }

  protected readonly timeLabel = instanceTimeLabel;

  protected colorOf(i: TaskInstance): string {
    const l = i.task.list_id ? this.store.listsById().get(i.task.list_id) : undefined;
    return l?.color ?? 'none';
  }
}
