import { Component, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { CdkDrag, CdkDragDrop, CdkDropList } from '@angular/cdk/drag-drop';
import { Router } from '@angular/router';
import { TaskInstance } from '../../core/models';
import { toDateInput } from '../../core/recurrence';
import { TasksStore } from '../../core/tasks.store';
import { TaskRow } from '../../shared/task-row';
import { SpanBanner } from '../../shared/span-banner';
import { formatDuration } from './calendar-utils';

/** One day as a big card: date, how booked it is, its tasks, and a quick-add box. Today's card is dark. */
@Component({
  selector: 'app-day-card',
  imports: [DatePipe, TaskRow, CdkDrag, CdkDropList, SpanBanner],
  host: { '[class.hero]': 'isToday()', '[class.card]': '!isToday()' },
  template: `
    <div class="top">
      <div>
        <span class="eyebrow">{{ date() | date: 'EEEE' }}</span>
        <span class="big-number num">{{ date() | date: 'd' }}</span>
      </div>
      @if (isToday()) { <span class="pill">Today</span> }
      @else { <span class="month">{{ date() | date: 'MMM' }}</span> }
    </div>

    <div class="load">
      <div class="labels">
        <span>{{ bookedLabel() }}</span>
        @if (items().length) { <span>{{ doneCount() }} of {{ items().length }} done</span> }
      </div>
      <div class="meter"><span [style.width.%]="loadPct()"></span></div>
    </div>

    @if (banners().length) {
      <div class="banners">
        @for (b of banners(); track b.task.id + (b.occurrenceKey ?? '')) {
          <app-span-banner [item]="b" [list]="listFor(b)" (open)="open($event)" />
        }
      </div>
    }

    <div class="tasks" cdkDropList [cdkDropListData]="date()" [cdkDropListAutoScrollStep]="6" (cdkDropListDropped)="dropped($event)"
      [attr.aria-label]="'Tasks on ' + (date() | date: 'EEEE d MMMM')">
      @for (i of tasks(); track i.task.id + (i.occurrenceKey ?? '')) {
        <div cdkDrag [cdkDragData]="i" [cdkDragStartDelay]="{ touch: 350, mouse: 0 }"
          (cdkDragStarted)="store.dragging.set(true)" (cdkDragEnded)="store.dragging.set(false)">
          <app-task-row [item]="i" [list]="listFor(i)" (toggle)="store.toggleDone($event)" (open)="open($event)" />
        </div>
      } @empty {
        @if (!banners().length) { <p class="empty">A clear day. Add something, or keep it that way.</p> }
      }
    </div>

    <form class="add" (submit)="$event.preventDefault(); add()">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"
        stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      <label class="sr-only" [attr.for]="inputId()">Add to {{ date() | date: 'EEEE' }}</label>
      <input [id]="inputId()" type="text" autocomplete="off" enterkeyhint="done"
        [placeholder]="'Add to ' + (date() | date: 'EEEE') + '…'"
        [value]="draft()" (input)="draft.set($any($event.target).value)" />
    </form>
  `,
  styles: `
    :host {
      box-sizing: border-box; height: 100%; border-radius: var(--radius-card);
      padding: 22px 20px 14px; display: flex; flex-direction: column; gap: 16px; min-height: 0;
    }
    .top { display: flex; justify-content: space-between; align-items: flex-start; }
    .top > div { display: flex; flex-direction: column; }
    .num { font-size: 88px; }
    .month { font-size: 13px; font-weight: 500; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
    .load { display: flex; flex-direction: column; gap: 6px; }
    .labels { display: flex; justify-content: space-between; font-size: 13px; opacity: 0.85; }
    .banners { display: flex; flex-direction: column; gap: 6px; margin-top: -4px; }
    .tasks { flex: 1; min-height: 60px; overflow-y: auto; margin: 0 -8px; padding: 0 8px; display: flex; flex-direction: column; }
    .empty { margin: 8px; font-size: 15px; line-height: 1.5; opacity: 0.75; }
    .add {
      display: flex; align-items: center; gap: 10px; padding: 0 14px; border-radius: 16px;
      background: var(--bg); border: 1px solid var(--border); opacity: 0.95;
    }
    :host(.hero) .add { background: var(--hero-soft); border-color: transparent; }
    .add input { flex: 1; min-width: 0; border: none; outline: none; background: transparent; height: var(--tap); font-size: 15px; }
    .add input::placeholder { color: inherit; opacity: 0.6; }
  `,
})
export class DayCard {
  readonly date = input.required<Date>();
  readonly isToday = input(false);

  protected readonly store = inject(TasksStore);
  private readonly router = inject(Router);
  protected readonly draft = signal('');

  protected readonly items = computed(() => this.store.instancesOn(this.date()));
  /** Multi-day items (shown as banners) vs. this day's own tasks */
  protected readonly banners = computed(() => this.items().filter((i) => i.span));
  protected readonly tasks = computed(() => this.items().filter((i) => !i.span));
  protected readonly doneCount = computed(() => this.items().filter((i) => i.done).length);
  private readonly bookedMins = computed(() => this.store.bookedMinutes(this.items(), this.date()));
  protected readonly bookedLabel = computed(() =>
    this.bookedMins() ? `${formatDuration(this.bookedMins())} booked` : this.items().length ? 'No timed tasks' : 'Nothing booked',
  );
  /** Full bar = a 10-hour day */
  protected readonly loadPct = computed(() => Math.min(100, (this.bookedMins() / 600) * 100));
  protected readonly inputId = computed(() => `add-${this.date().toDateString().replace(/\s/g, '-')}`);

  protected listFor(i: TaskInstance) {
    return i.task.list_id ? this.store.listsById().get(i.task.list_id) : undefined;
  }

  protected open(i: TaskInstance): void {
    void this.router.navigate(['/task', i.task.id], { queryParams: i.occurrenceKey ? { occ: i.occurrenceKey } : i.span ? { day: toDateInput(this.date()) } : {} });
  }

  /** A task dropped here from another day (or from Unscheduled) moves to this day. */
  protected dropped(e: CdkDragDrop<any>): void {
    if (e.previousContainer === e.container) return; // reordering within a day isn't a thing (sorted by time)
    void this.store.moveToDay(e.item.data as TaskInstance, this.date());
  }

  protected async add(): Promise<void> {
    const title = this.draft().trim();
    if (!title) return;
    this.draft.set('');
    await this.store.addOnDay(title, this.date());
  }
}
