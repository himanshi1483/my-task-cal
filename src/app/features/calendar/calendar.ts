import { afterNextRender, Component, computed, ElementRef, inject, Injector, signal, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { CdkDrag, CdkDragDrop, CdkDropList, CdkDropListGroup } from '@angular/cdk/drag-drop';
import { CdkScrollable } from '@angular/cdk/scrolling';
import { TaskInstance } from '../../core/models';
import { TaskRow } from '../../shared/task-row';
import { addDays, startOfDay } from '../../core/recurrence';
import { TasksStore } from '../../core/tasks.store';
import { addMonths, daysBetween, sameDay, startOfMonth } from './calendar-utils';
import { DayCard } from './day-card';
import { MonthView } from './month-view';
import { WeekView } from './week-view';
import { Router } from '@angular/router';

type View = 'days' | 'week' | 'month';
type MonthLayout = 'grid' | 'list';
const LAYOUT_KEY = 'mytasks.monthLayout';

const dayId = (d: Date) => `day-${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

@Component({
  selector: 'app-calendar',
  imports: [DatePipe, DayCard, MonthView, WeekView, CdkDrag, CdkDropList, CdkDropListGroup, CdkScrollable, TaskRow],
  template: `
    <header class="head">
      <div class="row">
        <div class="title">
          <span class="eyebrow year">{{ view() === 'week' ? weekRange() : (headerDate() | date: 'y') }}</span>
          <h1 class="display">{{ headerDate() | date: 'MMMM' }}</h1>
        </div>
        <div class="actions">
          @if (view() === 'days') {
            <button type="button" class="round" aria-label="Previous day" (click)="step(-1)">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
            </button>
            <button type="button" class="round" aria-label="Next day" (click)="step(1)">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>
            </button>
          } @else if (view() === 'week') {
            <button type="button" class="round" aria-label="Previous week" (click)="shiftWeek(-1)">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
            </button>
            <button type="button" class="round" aria-label="Next week" (click)="shiftWeek(1)">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>
            </button>
          } @else {
            <button type="button" class="round" aria-label="Previous month" (click)="shiftMonth(-1)">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
            </button>
            <button type="button" class="round" aria-label="Next month" (click)="shiftMonth(1)">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>
            </button>
          }
          <button type="button" class="btn primary today" (click)="goToday()">Today</button>
        </div>
      </div>

      <div class="row">
        <div class="tabs" role="tablist" aria-label="Calendar view">
          <button type="button" role="tab" [attr.aria-selected]="view() === 'days'" (click)="showDays()">Days</button>
          <button type="button" role="tab" [attr.aria-selected]="view() === 'week'" (click)="view.set('week')">Week</button>
          <button type="button" role="tab" [attr.aria-selected]="view() === 'month'" (click)="view.set('month')">Month</button>
        </div>
        @if (view() === 'month') {
          <div class="seg" role="group" aria-label="Month layout">
            <button type="button" aria-label="Grid" [attr.aria-pressed]="layout() === 'grid'" (click)="setLayout('grid')">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>
            </button>
            <button type="button" aria-label="List" [attr.aria-pressed]="layout() === 'list'" (click)="setLayout('list')">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>
            </button>
          </div>
        }
      </div>
    </header>

    @if (view() === 'days') {
      <div class="days-wrap" cdkDropListGroup>
        <aside class="unscheduled card" aria-labelledby="uns-h">
          <h2 id="uns-h" class="display">Unscheduled</h2>
          <p class="hint">Drag onto a day to plan it</p>
          <div class="uns-list" cdkDropList [cdkDropListData]="null" (cdkDropListDropped)="unschedule($event)">
            @for (i of unscheduled(); track i.task.id) {
              <div cdkDrag [cdkDragData]="i" (cdkDragStarted)="store.dragging.set(true)" (cdkDragEnded)="store.dragging.set(false)">
                <app-task-row [item]="i" [list]="listFor(i)" (toggle)="store.toggleDone($event)" />
              </div>
            } @empty {
              <p class="hint">Nothing here. Drop a task to clear its date.</p>
            }
          </div>
        </aside>
        <div class="cards" cdkScrollable #scroller [class.dragging]="store.dragging()" (scroll)="onScroll()" tabindex="0" aria-label="Days — swipe sideways">
          @for (d of days(); track d.getTime()) {
            <app-day-card class="slot" [id]="dayIdOf(d)" [date]="d" [isToday]="isToday(d)" />
          }
        </div>
      </div>
    } @else if (view() === 'week') {
      <div class="month">
        <app-week-view [weekStart]="weekStart()" (openTask)="openTask($event)" (openDay)="openDay($event)" />
      </div>
    } @else {
      <div class="month">
        <app-month-view [month]="viewMonth()" [layout]="layout()" [(selected)]="selectedDay" (openDay)="openDay($event)" />
      </div>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; height: calc(100dvh - var(--nav-h)); min-height: 520px; }
    .head { padding: 22px 16px 12px; display: flex; flex-direction: column; gap: 14px; }
    .row { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
    .title { display: flex; flex-direction: column; }
    .year { color: var(--muted); opacity: 1; }
    h1 { font-size: 30px; font-weight: 600; }
    .actions { display: flex; gap: 6px; align-items: center; }
    .round {
      width: var(--tap); height: var(--tap); border-radius: 22px; border: 1px solid var(--border);
      background: var(--surface); display: flex; align-items: center; justify-content: center;
    }
    .today { padding: 0 16px; }
    .tabs { flex: 1; max-width: 420px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; padding: 4px; border-radius: 14px; background: var(--track); }
    .tabs button { min-height: 40px; border: none; border-radius: 11px; background: transparent; color: var(--muted); font-weight: 500; }
    .tabs button[aria-selected='true'] { background: var(--surface); color: var(--text); font-weight: 600; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.14); }
    .seg { display: flex; gap: 2px; padding: 2px; border-radius: 24px; background: var(--track); }
    .seg button { width: 40px; height: 40px; border: none; border-radius: 20px; background: transparent; color: var(--muted); display: flex; align-items: center; justify-content: center; }
    .seg button[aria-pressed='true'] { background: var(--surface); color: var(--text); box-shadow: 0 1px 3px rgba(0, 0, 0, 0.14); }

    .cards {
      position: relative; flex: 1; min-height: 0; display: flex; gap: 16px; overflow-x: auto; overflow-y: hidden;
      padding: 0 16px 16px; scroll-snap-type: x mandatory; scroll-padding-inline: 16px;
      scrollbar-width: none; overscroll-behavior-x: contain; outline: none;
    }
    .cards::-webkit-scrollbar { display: none; }
    .cards.dragging { scroll-snap-type: none; }
    .days-wrap { flex: 1; min-height: 0; display: flex; }
    .unscheduled { display: none; }
    .uns-list { flex: 1; min-height: 80px; overflow-y: auto; margin: 0 -8px; padding: 0 8px; }
    .unscheduled h2 { font-size: 18px; font-weight: 600; }
    .hint { margin: 0; font-size: 13px; color: var(--muted); }
    @media (min-width: 900px) {
      .unscheduled {
        display: flex; flex-direction: column; gap: 6px; flex: 0 0 260px; margin: 0 0 16px 28px;
        padding: 18px 14px 12px; border-radius: var(--radius-card);
      }
      .days-wrap .cards { padding-left: 16px; scroll-padding-inline: 16px; }
    }
    .slot { flex: 0 0 min(calc(100% - 40px), 340px); scroll-snap-align: start; }
    .month { flex: 1; min-height: 0; overflow-y: auto; padding: 4px 16px 20px; }
    @media (min-width: 900px) { .head, .cards, .month { padding-left: 28px; padding-right: 28px; } .cards { scroll-padding-inline: 28px; } }
  `,
})
export class Calendar {
  protected readonly store = inject(TasksStore);
  private readonly injector = inject(Injector);
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  protected readonly view = signal<View>('days');
  protected readonly layout = signal<MonthLayout>(readLayout());
  protected readonly viewMonth = signal(startOfMonth(new Date()));
  protected readonly weekStart = signal(mondayOf(new Date()));
  protected readonly weekRange = computed(() => {
    const a = this.weekStart();
    const b = addDays(a, 6);
    const mon = (d: Date) => d.toLocaleDateString(undefined, { month: 'short' });
    return a.getMonth() === b.getMonth()
      ? `${a.getDate()} – ${b.getDate()} ${mon(b)}`
      : `${a.getDate()} ${mon(a)} – ${b.getDate()} ${mon(b)}`;
  });
  private readonly router = inject(Router);
  protected readonly selectedDay = signal(startOfDay(new Date()));

  /** Range of day cards; grows as you swipe towards either end. */
  private readonly rangeStart = signal(addDays(startOfDay(new Date()), -14));
  private readonly rangeEnd = signal(addDays(startOfDay(new Date()), 60));
  protected readonly days = computed(() => daysBetween(this.rangeStart(), this.rangeEnd()));
  private readonly focusedIndex = signal(14);

  protected readonly headerDate = computed(() =>
    this.view() === 'month' ? this.viewMonth() : this.view() === 'week' ? addDays(this.weekStart(), 3) : (this.days()[this.focusedIndex()] ?? new Date()),
  );

  constructor() {
    afterNextRender(() => this.scrollToDate(startOfDay(new Date()), 'instant'));
  }

  protected readonly unscheduled = computed<TaskInstance[]>(() =>
    this.store.unscheduled().map((task) => ({ task, start: null, end: null, occurrenceKey: null, done: task.status === 'done' })),
  );

  protected listFor(i: TaskInstance) {
    return i.task.list_id ? this.store.listsById().get(i.task.list_id) : undefined;
  }

  /** Dropped on Unscheduled: clear the task's date. */
  protected unschedule(e: CdkDragDrop<any>): void {
    if (e.previousContainer === e.container) return;
    void this.store.moveToDay(e.item.data as TaskInstance, null);
  }

  protected isToday(d: Date): boolean {
    return sameDay(d, this.store.now());
  }

  protected dayIdOf(d: Date): string {
    return dayId(d);
  }

  protected onScroll(): void {
    const el = this.scroller()?.nativeElement;
    const first = el?.querySelector<HTMLElement>('.slot');
    if (!el || !first) return;
    const step = first.offsetWidth + 16; // card width + gap
    const i = Math.round(el.scrollLeft / step);
    if (i !== this.focusedIndex()) this.focusedIndex.set(i);
    // Near the end: add another month of cards
    if (i > this.days().length - 7) this.rangeEnd.update((d) => addDays(d, 30));
  }

  protected step(n: number): void {
    const target = this.days()[Math.max(0, this.focusedIndex() + n)];
    if (target) this.scrollToDate(target, 'smooth');
  }

  protected shiftWeek(n: number): void {
    this.weekStart.update((w) => addDays(w, 7 * n));
  }

  protected openTask(i: TaskInstance): void {
    void this.router.navigate(['/task', i.task.id], { queryParams: i.occurrenceKey ? { occ: i.occurrenceKey } : {} });
  }

  protected goToday(): void {
    const today = startOfDay(new Date());
    this.weekStart.set(mondayOf(today));
    this.viewMonth.set(startOfMonth(today));
    this.selectedDay.set(today);
    if (this.view() === 'days') this.scrollToDate(today, 'smooth');
    else if (this.view() === 'month') this.showDays();
  }

  protected showDays(): void {
    this.view.set('days');
    const target = this.selectedDay();
    afterNextRender(() => this.scrollToDate(target, 'instant'), { injector: this.injector });
  }

  protected openDay(d: Date): void {
    this.selectedDay.set(startOfDay(d));
    this.showDays();
  }

  protected shiftMonth(n: number): void {
    const m = addMonths(this.viewMonth(), n);
    this.viewMonth.set(m);
    this.selectedDay.set(sameDay(startOfMonth(new Date()), m) ? startOfDay(new Date()) : m);
  }

  protected setLayout(l: MonthLayout): void {
    this.layout.set(l);
    try {
      localStorage.setItem(LAYOUT_KEY, l);
    } catch {
      /* per-device preference only */
    }
  }

  /** Make sure the date has a card, then scroll it to the left edge. */
  private scrollToDate(d: Date, behavior: ScrollBehavior): void {
    const day = startOfDay(d);
    if (day < this.rangeStart()) this.rangeStart.set(addDays(day, -14));
    if (day > this.rangeEnd()) this.rangeEnd.set(addDays(day, 30));
    afterNextRender(
      () => {
        const el = this.scroller()?.nativeElement;
        const card = el?.querySelector<HTMLElement>('#' + dayId(day));
        if (!el || !card) return;
        el.scrollTo({ left: card.offsetLeft - parseFloat(getComputedStyle(el).paddingLeft), behavior });
        this.focusedIndex.set(this.days().findIndex((x) => sameDay(x, day)));
      },
      { injector: this.injector },
    );
  }
}

function readLayout(): MonthLayout {
  try {
    return localStorage.getItem(LAYOUT_KEY) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

/** Monday of the week containing `d` (weeks start on Monday). */
function mondayOf(d: Date): Date {
  const day = startOfDay(d);
  return addDays(day, -((day.getDay() + 6) % 7));
}
