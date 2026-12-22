import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth';
import { TaskInstance } from '../../core/models';
import { TasksStore } from '../../core/tasks.store';
import { TaskRow } from '../../shared/task-row';

@Component({
  selector: 'app-today',
  imports: [DatePipe, RouterLink, TaskRow],
  template: `
    <div class="page">
      <section class="hero summary" aria-label="Today summary">
        <div class="top">
          <div>
            <span class="eyebrow">{{ store.now() | date: 'EEEE · MMMM' }}</span>
            <h1 class="big-number">{{ store.now() | date: 'd' }}</h1>
          </div>
          <span class="pill">Today</span>
        </div>
        <div class="progress">
          <div class="labels">
            <span>{{ bookedLabel() }}</span><span>{{ doneCount() }} of {{ total() }} done</span>
          </div>
          <div class="meter"><span [style.width.%]="progressPct()"></span></div>
        </div>
        @if (next(); as n) {
          <div class="next">
            <span class="next-label">Next</span>
            <span class="next-body">
              <span class="next-title">{{ n.task.title }}</span>
              <span class="next-when">{{ n.start | date: 'H:mm' }} · {{ untilLabel(n) }}</span>
            </span>
          </div>
        } @else if (total() > 0) {
          <div class="next"><span class="next-label">Clear</span><span class="next-body">Nothing else timed today.</span></div>
        }
      </section>

      @if (store.loading()) {
        <p class="muted">Loading…</p>
      }

      <section class="card block" aria-labelledby="sched-h">
        <h2 id="sched-h">Schedule</h2>
        @for (i of schedule(); track i.task.id + (i.occurrenceKey ?? '')) {
          <app-task-row [item]="i" [list]="listFor(i)" (toggle)="store.toggleDone($event)" (open)="open($event)" />
        } @empty {
          <p class="empty">Nothing scheduled today.</p>
        }
      </section>

      <section class="card block" aria-labelledby="any-h">
        <h2 id="any-h">Anytime</h2>
        @for (i of anytime(); track i.task.id) {
          <app-task-row [item]="i" [list]="listFor(i)" (toggle)="store.toggleDone($event)" (open)="open($event)" />
        } @empty {
          <p class="empty">No loose ends.</p>
        }
      </section>

      @if (store.error(); as err) {
        <p role="alert" class="error">Couldn't sync: {{ err }}</p>
      }
    </div>

    <form class="quick" (submit)="$event.preventDefault(); quickAdd()">
      <label for="quick" class="sr-only">Quick add</label>
      <input id="quick" type="text" autocomplete="off" placeholder="Add a task — start with ! for an idea"
        [value]="draft()" (input)="draft.set($any($event.target).value)" />
      <a routerLink="/task/new" class="plus" aria-label="Add with details">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"
          stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      </a>
    </form>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    .page { padding: 20px 16px 12px; display: flex; flex-direction: column; gap: 14px; }
    .summary { padding: 22px; display: flex; flex-direction: column; gap: 16px; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; }
    h1 { font-size: 88px; }
    .progress { display: flex; flex-direction: column; gap: 6px; }
    .labels { display: flex; justify-content: space-between; font-size: 13px; opacity: 0.85; }
    .next { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 18px; background: var(--hero-soft); }
    .next-label { font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--hero-time); }
    .next-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
    .next-title { font-size: 16px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .next-when { font-size: 13px; opacity: 0.8; }
    .block { padding: 16px 14px 10px 6px; }
    h2 { font-size: 18px; font-weight: 600; margin: 0 0 4px 12px; }
    .empty, .muted { margin: 6px 12px 10px; color: var(--muted); font-size: 14px; }
    .error { color: var(--time); font-size: 14px; margin: 0 4px; }
    .quick {
      position: sticky; bottom: calc(72px + env(safe-area-inset-bottom)); margin: 0 16px;
      display: flex; align-items: center; gap: 10px; padding: 4px 4px 4px 18px;
      background: var(--surface); border: 1px solid var(--border); border-radius: 28px;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.08);
    }
    .quick input { flex: 1; min-width: 0; border: none; outline: none; background: transparent; height: var(--tap); font-size: 15px; }
    .plus {
      width: 48px; height: 48px; border-radius: 24px; flex-shrink: 0; display: flex; align-items: center; justify-content: center;
      background: var(--hero); color: var(--hero-time);
    }
    @media (min-width: 900px) { .quick { bottom: 16px; } }
  `,
})
export class Today {
  protected readonly store = inject(TasksStore);
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);
  protected readonly draft = signal('');

  protected readonly schedule = computed(() => this.store.instancesOn(this.store.now()));
  protected readonly anytime = computed<TaskInstance[]>(() =>
    this.store.unscheduled().map((task) => ({
      task, start: null, end: null, occurrenceKey: null, done: task.status === 'done',
    })),
  );
  private readonly all = computed(() => [...this.schedule(), ...this.anytime()]);
  protected readonly total = computed(() => this.all().length);
  protected readonly doneCount = computed(() => this.all().filter((i) => i.done).length);
  protected readonly progressPct = computed(() => (this.total() ? (this.doneCount() / this.total()) * 100 : 0));
  protected readonly bookedLabel = computed(() => {
    const mins = Math.round(this.store.bookedMinutes(this.schedule()));
    if (!mins) return 'Nothing booked';
    const h = Math.floor(mins / 60), m = mins % 60;
    return `${h ? h + 'h' : ''}${h && m ? ' ' : ''}${m ? m + 'm' : ''} booked`;
  });
  protected readonly next = computed(() => {
    const now = this.store.now().getTime();
    return this.schedule().find((i) => !i.done && i.start && new Date(i.start).getTime() > now) ?? null;
  });

  protected untilLabel(i: TaskInstance): string {
    const mins = Math.round((new Date(i.start!).getTime() - this.store.now().getTime()) / 60_000);
    if (mins < 60) return `in ${mins} min`;
    const h = Math.floor(mins / 60);
    return `in ${h}h${mins % 60 ? ' ' + (mins % 60) + 'm' : ''}`;
  }

  protected listFor(i: TaskInstance) {
    return i.task.list_id ? this.store.listsById().get(i.task.list_id) : undefined;
  }

  protected open(i: TaskInstance): void {
    void this.router.navigate(['/task', i.task.id], { queryParams: i.occurrenceKey ? { occ: i.occurrenceKey } : {} });
  }

  protected async quickAdd(): Promise<void> {
    const raw = this.draft().trim();
    if (!raw) return;
    const isIdea = raw.startsWith('!');
    const title = isIdea ? raw.slice(1).trim() : raw;
    if (!title) return;
    this.draft.set('');
    await this.store.addTask({ title, kind: isIdea ? 'idea' : 'task' });
  }
}
