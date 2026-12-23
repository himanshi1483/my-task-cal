import { Component, computed, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TaskInstance, TaskList } from '../core/models';

/** One tickable task line: checkbox, title, time range, list chip, reminder bell. */
@Component({
  selector: 'app-task-row',
  imports: [DatePipe],
  template: `
    <div class="row" [class.done]="item().done">
      <button
        type="button"
        class="check"
        [attr.aria-label]="(item().done ? 'Mark not done: ' : 'Mark done: ') + item().task.title"
        [attr.aria-pressed]="item().done"
        (click)="toggle.emit(item())"
      >
        <span class="box">
          @if (item().done) {
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"
              stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L19 7" /></svg>
          }
        </span>
      </button>
      <a class="body" [href]="'/task/' + item().task.id" (click)="$event.preventDefault(); open.emit(item())">
        <span class="title">{{ item().task.title }}</span>
        <span class="meta">
          @if (showDay() && item().start) {
            <span class="time">{{ item().start | date: 'EEE d MMM' }}@if (!item().task.all_day) { · {{ item().start | date: 'H:mm' }}}</span>
          } @else if (item().task.all_day && item().start) {
            <span class="time">All day</span>
          } @else if (item().start) {
            <span class="time">
              {{ item().start | date: 'H:mm' }}@if (item().end) {–{{ item().end | date: 'H:mm' }}}
            </span>
          } @else {
            <span class="anytime">Anytime</span>
          }
          @if (list(); as l) {
            <span class="list-chip" [class]="'list-chip ' + (l.color ?? 'personal')">{{ l.name }}</span>
          }
          @if (hasReminder()) {
            <svg class="bell" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Reminder set">
              <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
            </svg>
          }
        </span>
      </a>
    </div>
  `,
  styles: `
    .row { display: flex; align-items: center; gap: 4px; min-height: 56px; }
    .check {
      width: var(--tap); height: var(--tap); flex-shrink: 0; border: none; background: transparent;
      display: flex; align-items: center; justify-content: center; padding: 0;
    }
    .box {
      width: 24px; height: 24px; border-radius: 12px; display: flex; align-items: center; justify-content: center;
      border: 2px solid var(--muted); color: var(--on-accent);
    }
    .done .box { background: var(--accent); border-color: var(--accent); }
    :host-context(.hero) .box { border-color: rgba(255, 255, 255, 0.7); }
    :host-context(.hero) .done .box { background: #fff; border-color: #fff; color: var(--hero); }
    .body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; text-decoration: none; }
    .title { font-size: 16px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .done .title { text-decoration: line-through; opacity: 0.55; }
    .meta { display: flex; gap: 8px; align-items: center; font-size: 12px; }
    .anytime { color: var(--muted); }
    .bell { color: var(--time); }
    :host-context(.hero) .bell { color: var(--hero-time); }
  `,
})
export class TaskRow {
  readonly item = input.required<TaskInstance>();
  readonly list = input<TaskList | undefined>(undefined);
  /** Show the date before the time (used for overdue tasks from earlier days). */
  readonly showDay = input(false);
  readonly toggle = output<TaskInstance>();
  readonly open = output<TaskInstance>();
  protected readonly hasReminder = computed(() => this.item().task.remind_minutes_before.length > 0);
}
