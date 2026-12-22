import { afterNextRender, Component, computed, inject, Injector, model } from '@angular/core';
import type { CheckItem } from '../../core/note-crypto';

/** Checklist editor: tick items off, Enter adds the next item, empty + Backspace removes it. */
@Component({
  selector: 'app-checklist',
  template: `
    <ul class="list" role="list">
      @for (it of items(); track it.id) {
        <li class="item" [class.done]="it.done">
          <button type="button" class="box" role="checkbox" [attr.aria-checked]="it.done"
            [attr.aria-label]="(it.done ? 'Untick ' : 'Tick ') + (it.text || 'item')" (click)="toggle(it.id)">
            @if (it.done) {
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
            }
          </button>
          <input class="text" [id]="'ci-' + it.id" [value]="it.text" placeholder="List item" autocomplete="off" aria-label="List item"
            (input)="setText(it.id, $any($event.target).value)"
            (keydown.enter)="$event.preventDefault(); add(it.id)"
            (keydown.backspace)="maybeRemove($event, it)" />
          <button type="button" class="x" aria-label="Remove item" (click)="remove(it.id)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </li>
      }
    </ul>
    <button type="button" class="add" (click)="add()">+ Add item</button>
    @if (doneCount()) {
      <p class="meta">{{ doneCount() }} of {{ items().length }} done ·
        <button type="button" class="linkish" (click)="clearDone()">Clear done</button>
      </p>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 6px; }
    .list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
    .item { display: flex; align-items: center; gap: 10px; min-height: var(--tap); border-bottom: 1px solid var(--border); }
    .box {
      width: 24px; height: 24px; flex-shrink: 0; border-radius: 8px; border: 2px solid var(--border);
      background: var(--surface); display: flex; align-items: center; justify-content: center; color: var(--on-accent); padding: 0;
    }
    .done .box { background: var(--accent); border-color: var(--accent); }
    .text { flex: 1; min-width: 0; border: none; outline: none; background: transparent; font-size: 16px; padding: 10px 0; }
    .done .text { text-decoration: line-through; color: var(--muted); }
    .x { width: 36px; height: 36px; border: none; background: none; color: var(--muted); opacity: 0.6; display: flex; align-items: center; justify-content: center; }
    .x:hover, .x:focus-visible { opacity: 1; }
    .add { align-self: flex-start; border: none; background: none; color: var(--accent); font-weight: 400; min-height: var(--tap); padding: 0; font-size: 15px; }
    .meta { margin: 0; font-size: 13px; color: var(--muted); }
    .linkish { border: none; background: none; padding: 0; color: var(--accent); font-weight: 400; font-size: 13px; }
  `,
})
export class Checklist {
  /** Two-way bound: updated synchronously, so fast typing never works from a stale list. */
  private readonly injector = inject(Injector);
  readonly items = model.required<CheckItem[]>();
  protected readonly doneCount = computed(() => this.items().filter((i) => i.done).length);

  protected toggle(id: string): void {
    this.items.set(this.items().map((i) => (i.id === id ? { ...i, done: !i.done } : i)));
  }

  protected setText(id: string, text: string): void {
    this.items.set(this.items().map((i) => (i.id === id ? { ...i, text } : i)));
  }

  /** Add an item after `afterId` (or at the end) and focus it. */
  protected add(afterId?: string): void {
    const item: CheckItem = { id: crypto.randomUUID(), text: '', done: false };
    const list = [...this.items()];
    const at = afterId ? list.findIndex((i) => i.id === afterId) + 1 : list.length;
    list.splice(at, 0, item);
    this.items.set(list);
    this.focusAfterRender('ci-' + item.id);
  }

  protected remove(id: string): void {
    this.items.set(this.items().filter((i) => i.id !== id));
  }

  protected maybeRemove(e: Event, it: CheckItem): void {
    if (it.text) return;
    e.preventDefault();
    const list = this.items();
    const prev = list[list.findIndex((i) => i.id === it.id) - 1];
    this.remove(it.id);
    if (prev) this.focusAfterRender('ci-' + prev.id);
  }

  protected clearDone(): void {
    this.items.set(this.items().filter((i) => !i.done));
  }

  /** Focus a field once the new row is actually on screen. */
  private focusAfterRender(id: string): void {
    afterNextRender(() => document.getElementById(id)?.focus(), { injector: this.injector });
  }
}
