import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TasksStore } from '../../core/tasks.store';

/** Ideas = tasks with kind 'idea' and no date. "#tag" in the text becomes a filter tag (kept in the title for now). */
@Component({
  selector: 'app-ideas',
  imports: [DatePipe, RouterLink],
  template: `
    <div class="page">
      <section class="hero capture" aria-label="Capture an idea">
        <div class="top">
          <div>
            <span class="eyebrow">Ideas</span>
            <h1 class="big-number">{{ store.ideas().length }}</h1>
          </div>
          <span class="tag-pill">No dates</span>
        </div>
        <label for="idea" class="sr-only">New idea</label>
        <textarea id="idea" rows="2" placeholder="What's the idea? Add #tag to file it"
          [value]="draft()" (input)="draft.set($any($event.target).value)"
          (keydown.control.enter)="save()" (keydown.meta.enter)="save()"></textarea>
        <button type="button" class="btn hero-btn save" (click)="save()" [disabled]="!draft().trim()">Save idea</button>
      </section>

      @if (tags().length) {
        <div class="filters" role="group" aria-label="Filter ideas">
          <button type="button" class="chip" [attr.aria-pressed]="!filter()" (click)="filter.set(null)">All</button>
          @for (t of tags(); track t) {
            <button type="button" class="chip" [attr.aria-pressed]="filter() === t" (click)="filter.set(t)">#{{ t }}</button>
          }
        </div>
      }

      @for (idea of visible(); track idea.id) {
        <article class="card idea">
          <p>{{ idea.title }}</p>
          <div class="foot">
            <span class="age">{{ idea.created_at | date: 'd MMM' }}</span>
            <span class="actions">
              <a [routerLink]="['/task', idea.id]" aria-label="Schedule as task" class="icon">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                  stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM16 2v4M8 2v4M3 10h18M12 14v4M10 16h4" /></svg>
              </a>
              <button type="button" class="icon" aria-label="Archive idea" (click)="store.updateTask(idea.id, { status: 'archived' })">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                  stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h18v5H3zM4 9v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9M10 13h4" /></svg>
              </button>
            </span>
          </div>
        </article>
      } @empty {
        <p class="empty">Nothing here yet.</p>
      }
    </div>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    .page { padding: 20px 16px 16px; display: flex; flex-direction: column; gap: 14px; }
    .capture { padding: 22px 20px 16px; display: flex; flex-direction: column; gap: 14px; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; }
    h1 { font-size: 72px; }
    .tag-pill { padding: 6px 12px; border-radius: 14px; font-size: 13px; font-weight: 700; background: var(--hero-soft); }
    textarea {
      border: none; outline: none; resize: none; font-size: 17px; line-height: 1.45; color: inherit;
      background: var(--hero-soft); border-radius: 18px; padding: 12px 14px;
    }
    textarea::placeholder { color: inherit; opacity: 0.6; }
    .save { align-self: flex-end; }
    .filters { display: flex; flex-wrap: wrap; gap: 8px; }
    .idea { border-radius: var(--radius-panel); padding: 16px 8px 6px 18px; display: flex; flex-direction: column; gap: 8px; }
    .idea p { margin: 0; padding-right: 10px; font-size: 16px; line-height: 1.45; font-weight: 500; }
    .foot { display: flex; align-items: center; justify-content: space-between; }
    .age { font-size: 12px; color: var(--muted); }
    .actions { display: flex; }
    .icon { width: var(--tap); height: var(--tap); border: none; background: transparent; display: flex; align-items: center; justify-content: center; color: var(--muted); }
    .empty { text-align: center; color: var(--muted); font-size: 14px; }
  `,
})
export class Ideas {
  protected readonly store = inject(TasksStore);
  protected readonly draft = signal('');
  protected readonly filter = signal<string | null>(null);

  private static tagsOf(text: string): string[] {
    return [...text.matchAll(/#([\p{L}\p{N}_-]+)/gu)].map((m) => m[1].toLowerCase());
  }

  protected readonly tags = computed(() => [...new Set(this.store.ideas().flatMap((i) => Ideas.tagsOf(i.title)))].sort());
  protected readonly visible = computed(() => {
    const f = this.filter();
    return f ? this.store.ideas().filter((i) => Ideas.tagsOf(i.title).includes(f)) : this.store.ideas();
  });

  protected async save(): Promise<void> {
    const title = this.draft().trim();
    if (!title) return;
    this.draft.set('');
    await this.store.addTask({ title, kind: 'idea' });
  }
}
