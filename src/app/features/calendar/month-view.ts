import { Component, computed, inject, input, model, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TaskInstance } from '../../core/models';
import { startOfDay } from '../../core/recurrence';
import { TasksStore } from '../../core/tasks.store';
import { daysBetween, endOfMonth, formatDuration, heatLevel, sameDay, startOfMonth } from './calendar-utils';

interface DaySummary {
  date: Date;
  items: TaskInstance[];
  booked: number;
  level: number;
  isToday: boolean;
}

/** Month tab: Grid (heat map + selected-day preview) or List (agenda; empty days collapse to one line). */
@Component({
  selector: 'app-month-view',
  imports: [DatePipe],
  template: `
    @if (layout() === 'grid') {
      <div class="grid-wrap">
        <div class="grid" role="grid" [attr.aria-label]="(month() | date: 'MMMM y') ?? ''">
          @for (d of weekdays; track $index) { <span class="dow" aria-hidden="true">{{ d }}</span> }
          @for (cell of cells(); track $index) {
            @if (cell) {
              <button type="button" class="cell" [class]="'cell heat-' + cell.level"
                [class.today]="cell.isToday" [class.selected]="isSelected(cell.date)"
                [attr.aria-pressed]="isSelected(cell.date)" [attr.aria-label]="cellLabel(cell)"
                (click)="selected.set(cell.date)">
                {{ cell.date | date: 'd' }}
              </button>
            } @else { <span></span> }
          }
        </div>
        <div class="legend" aria-hidden="true">
          <span>Free</span>
          @for (l of [0, 1, 2, 3, 4]; track l) { <span class="swatch" [class]="'swatch heat-' + l"></span> }
          <span>Full</span>
        </div>

        @if (selectedSummary(); as s) {
          <section class="card preview" aria-live="polite">
            <div class="ph">
              <h2 class="display">{{ s.isToday ? 'Today · ' : '' }}{{ s.date | date: 'EEE d MMM' }}</h2>
              <span class="muted">{{ summaryLabel(s) }}</span>
            </div>
            @for (i of s.items.slice(0, 5); track i.task.id + (i.occurrenceKey ?? '')) {
              <div class="line">
                <span class="t time">{{ timeLabel(i) }}</span>
                <span class="dot" [style.background]="dotColor(i)"></span>
                <span class="title" [class.done]="i.done">{{ i.task.title }}</span>
              </div>
            } @empty {
              <p class="muted">Nothing planned.</p>
            }
            @if (s.items.length > 5) { <p class="muted">+{{ s.items.length - 5 }} more</p> }
            <button type="button" class="btn ghost" (click)="openDay.emit(s.date)">Open day card</button>
          </section>
        }
      </div>
    } @else {
      <div class="agenda">
        @for (s of agenda(); track s.date.getTime()) {
          @if (s.items.length) {
            <button type="button" class="day" [class.hero]="s.isToday" [class.card]="!s.isToday"
              [attr.aria-label]="(s.date | date: 'EEEE d MMMM') + ', ' + s.items.length + ' items. Open day.'"
              (click)="openDay.emit(s.date)">
              <span class="when">
                <span class="dow2">{{ s.date | date: 'EEE' }}</span>
                <span class="d display">{{ s.date | date: 'd' }}</span>
              </span>
              <span class="items">
                @for (i of s.items; track i.task.id + (i.occurrenceKey ?? '')) {
                  <span class="line">
                    <span class="t time">{{ timeLabel(i) }}</span>
                    <span class="dot" [style.background]="dotColor(i)"></span>
                    <span class="title" [class.done]="i.done">{{ i.task.title }}</span>
                  </span>
                }
              </span>
            </button>
          } @else {
            <div class="free"><span class="fd">{{ s.date | date: 'EEE d' }}</span><span class="rule"></span><span>Free</span></div>
          }
        }
      </div>
    }
  `,
  styles: `
    :host { display: block; }
    .grid-wrap { display: flex; flex-direction: column; gap: 14px; }
    .grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; }
    .dow { text-align: center; font-size: 12px; font-weight: 600; color: var(--muted); padding-bottom: 2px; }
    .cell {
      aspect-ratio: 1; min-height: 44px; border-radius: 12px; border: 2px solid transparent; padding: 0;
      font-family: var(--font-display); font-size: 16px; font-weight: 600; font-variant-numeric: tabular-nums;
      color: var(--text); background: var(--heat-0);
    }
    .heat-0 { background: var(--heat-0); } .heat-1 { background: var(--heat-1); }
    .heat-2 { background: var(--heat-2); } .heat-3 { background: var(--heat-3); }
    .heat-4 { background: var(--heat-4); color: var(--on-accent); }
    .cell.today { border-color: var(--time); }
    .cell.selected { border-color: var(--text); }
    .legend { display: flex; align-items: center; justify-content: flex-end; gap: 6px; font-size: 12px; color: var(--muted); }
    .swatch { width: 14px; height: 14px; border-radius: 4px; }
    .preview { border-radius: var(--radius-panel); padding: 18px; display: flex; flex-direction: column; gap: 10px; align-items: stretch; }
    .ph { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
    h2 { font-size: 22px; font-weight: 600; }
    .muted { margin: 0; color: var(--muted); font-size: 13px; }
    .preview .btn { align-self: flex-start; }
    .line { display: flex; gap: 10px; align-items: center; min-width: 0; min-height: 28px; }
    .t { width: 48px; flex-shrink: 0; font-size: 13px; text-align: left; }
    .dot { width: 8px; height: 8px; border-radius: 4px; flex-shrink: 0; }
    .title { flex: 1; min-width: 0; font-size: 15px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: left; }
    .title.done { text-decoration: line-through; opacity: 0.55; }
    .agenda { display: flex; flex-direction: column; gap: 6px; }
    .day {
      display: flex; gap: 14px; align-items: flex-start; width: 100%; padding: 14px 16px; border-radius: 20px;
      text-align: left; border: 1px solid var(--border); color: inherit;
    }
    .day.hero { border: none; color: var(--hero-text); }
    .day.card { color: var(--text); }
    .when { width: 48px; flex-shrink: 0; display: flex; flex-direction: column; }
    .dow2 { font-size: 12px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.75; }
    .d { font-size: 28px; font-weight: 600; line-height: 1; }
    .items { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
    .free { display: flex; align-items: center; gap: 12px; padding: 2px 16px; min-height: 28px; font-size: 13px; color: var(--muted); }
    .fd { width: 48px; flex-shrink: 0; }
    .rule { flex: 1; border-top: 1px dashed var(--border); }
    @media (min-width: 900px) {
      .grid-wrap { flex-direction: row; flex-wrap: wrap; align-items: flex-start; }
      .grid-wrap > .grid { flex: 2 1 420px; }
      .grid-wrap > .legend { order: 3; flex-basis: 100%; }
      .grid-wrap > .preview { flex: 1 1 260px; }
      .items { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 20px; }
    }
  `,
})
export class MonthView {
  readonly month = input.required<Date>();
  readonly layout = input<'grid' | 'list'>('grid');
  readonly selected = model.required<Date>();
  readonly openDay = output<Date>();

  private readonly store = inject(TasksStore);
  protected readonly weekdays = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

  private summarize(date: Date): DaySummary {
    const items = this.store.instancesOn(date);
    const booked = this.store.bookedMinutes(items, date);
    return { date, items, booked, level: heatLevel(booked, items.length), isToday: sameDay(date, this.store.now()) };
  }

  /** Month cells, Monday-first, with null padding before day 1. */
  protected readonly cells = computed<(DaySummary | null)[]>(() => {
    const first = startOfMonth(this.month());
    const lead = (first.getDay() + 6) % 7;
    const days = daysBetween(first, endOfMonth(this.month())).map((d) => this.summarize(d));
    return [...Array<null>(lead).fill(null), ...days];
  });

  protected readonly selectedSummary = computed(() => this.summarize(startOfDay(this.selected())));

  /** List: from today (if viewing the current month) or the 1st, to the end of the month. */
  protected readonly agenda = computed(() => {
    const today = startOfDay(this.store.now());
    const first = startOfMonth(this.month());
    const last = endOfMonth(this.month());
    const from = today >= first && today <= last ? today : first;
    return daysBetween(from, last).map((d) => this.summarize(d));
  });

  protected isSelected(d: Date): boolean {
    return sameDay(d, this.selected());
  }

  protected summaryLabel(s: DaySummary): string {
    if (!s.items.length) return 'Free';
    return `${s.items.length} item${s.items.length > 1 ? 's' : ''}${s.booked ? ' · ' + formatDuration(s.booked) : ''}`;
  }

  protected cellLabel(s: DaySummary): string {
    const d = s.date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    return `${d}${s.isToday ? ', today' : ''}, ${this.summaryLabel(s)}`;
  }

  protected timeLabel(i: TaskInstance): string {
    if (!i.start || i.task.all_day) return 'All day';
    const d = new Date(i.start);
    return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  protected dotColor(i: TaskInstance): string {
    const l = i.task.list_id ? this.store.listsById().get(i.task.list_id) : undefined;
    return l ? `var(--${l.color ?? 'personal'})` : 'var(--muted)';
  }
}
