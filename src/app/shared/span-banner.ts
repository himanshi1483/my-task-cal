import { Component, computed, input, output } from '@angular/core';
import { TaskInstance, TaskList } from '../core/models';

/** A multi-day item (trip, visit) shown as a coloured banner: "Sydney trip · Day 2 of 4". */
@Component({
  selector: 'app-span-banner',
  template: `
    <button type="button" class="banner" [class]="'banner ' + color()" (click)="open.emit(item())"
      [attr.aria-label]="item().task.title + ', day ' + item().span!.day + ' of ' + item().span!.of">
      <span class="title">{{ item().task.title }}</span>
      <span class="day">Day {{ item().span!.day }} of {{ item().span!.of }}</span>
    </button>
  `,
  styles: `
    :host { display: block; }
    .banner {
      width: 100%; min-height: 36px; border: none; border-radius: 10px; padding: 6px 12px;
      display: flex; align-items: center; justify-content: space-between; gap: 10px; text-align: left;
      font-size: 14px; font-weight: 600;
    }
    .title { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .day { flex-shrink: 0; font-size: 12px; font-weight: 500; opacity: 0.85; }
    .work { background: var(--work-bg); color: var(--work-fg); }
    .home { background: var(--home-bg); color: var(--home-fg); }
    .health { background: var(--health-bg); color: var(--health-fg); }
    .personal { background: var(--personal-bg); color: var(--personal-fg); }
  `,
})
export class SpanBanner {
  readonly item = input.required<TaskInstance>();
  readonly list = input<TaskList | undefined>(undefined);
  readonly open = output<TaskInstance>();
  protected readonly color = computed(() => this.list()?.color ?? 'personal');
}
