import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import type { CheckItem, LoginItem, NoteKind } from '../../core/note-crypto';
import { NotesStore, NoteView } from '../../core/notes.store';
import { VaultSheet } from './vault-sheet';

@Component({
  selector: 'app-notes',
  imports: [DatePipe, RouterLink, VaultSheet],
  template: `
    <div class="page">
      <header class="head">
        <h1 class="display">Notes</h1>
        @switch (store.vault.state()) {
          @case ('unlocked') {
            <button type="button" class="vault open" (click)="store.vault.lock()">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 7.5-2" /></svg>
              Unlocked · Lock now
            </button>
          }
          @case ('locked') {
            <button type="button" class="vault" (click)="askUnlock.set(true)">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
              Unlock
            </button>
          }
        }
      </header>

      <div class="new" role="group" aria-label="New note">
        <span class="new-label">New</span>
        <button type="button" class="type" (click)="newNote('text', false)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 6h14M5 12h14M5 18h9" /></svg>
          Note
        </button>
        <button type="button" class="type" (click)="newNote('checklist', false)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7l2 2 3-3M4 16l2 2 3-3M13 8h7M13 17h7" /></svg>
          Checklist
        </button>
        <button type="button" class="type" (click)="newNote('passwords', true)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M16 7l3 3" /></svg>
          Passwords
        </button>
        <button type="button" class="type" (click)="newNote('text', true)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
          Locked note
        </button>
      </div>

      <label for="search" class="sr-only">Search notes</label>
      <input id="search" class="search" type="search" placeholder="Search notes"
        [value]="query()" (input)="query.set($any($event.target).value)" />
      <div class="filters" role="tablist" aria-label="Show">
        @for (f of filters; track f.id) {
          <button type="button" role="tab" class="chip" [attr.aria-selected]="filter() === f.id" (click)="filter.set(f.id)">
            {{ f.label }} <span class="count">{{ counts()[f.id] }}</span>
          </button>
        }
      </div>
      @if (hiddenLocked() && query()) {
        <p class="hint">Locked notes aren't searched while locked.</p>
      }

      <div class="list">
        @for (n of visible(); track n.id) {
          <a class="note card" [routerLink]="['/notes', n.id]" [class.sealed]="n.locked && !n.readable">
            <span class="top">
              <span class="title">
                @if (n.locked) {
                  <svg class="lk" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Locked"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
                }
                {{ n.readable ? (n.title || untitled(n)) : lockedName(n) }}
              </span>
              @if (n.pinned) { <span class="pin">Pinned</span> }
            </span>
            <span class="preview">{{ n.readable ? preview(n) : 'Unlock to read' }}</span>
            <span class="date">{{ n.updatedAt | date: 'd MMM, h:mm a' }}</span>
          </a>
        } @empty {
          <p class="empty">{{ query() ? 'No notes match.' : 'No notes yet. Plain notes for everyday things, locked notes for private details.' }}</p>
        }
      </div>
    </div>

    @if (askUnlock()) {
      <app-vault-sheet (closed)="askUnlock.set(false); pendingLocked.set(false)" (unlocked)="onUnlocked()" />
    }
  `,
  styles: `
    :host { display: block; max-width: 760px; margin: 0 auto; }
    .page { padding: 22px 16px 24px; display: flex; flex-direction: column; gap: 14px; }
    .head { display: flex; justify-content: space-between; align-items: center; }
    h1 { font-size: 32px; font-weight: 500; }
    .vault {
      min-height: 40px; padding: 0 14px; border-radius: 20px; border: 1px solid var(--border); background: var(--surface);
      display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 500;
    }
    .vault.open { background: var(--hero); color: var(--hero-text); border-color: var(--hero); }
    .new { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .new-label { font-size: 13px; font-weight: 500; color: var(--muted); margin-right: 2px; }
    .type {
      min-height: 40px; padding: 0 14px; border-radius: 20px; border: 1px solid var(--border); background: var(--surface);
      display: inline-flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 400; color: var(--text);
    }
    .type:first-of-type { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
    .type svg { color: var(--time); }
    .type:first-of-type svg { color: inherit; }
    .filters { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; margin: -4px 0; padding: 2px 0; }
    .chip {
      flex-shrink: 0; min-height: 36px; padding: 0 12px; border-radius: 18px; border: 1px solid transparent; background: none;
      font-size: 13px; font-weight: 400; color: var(--muted); display: inline-flex; align-items: center; gap: 6px;
    }
    .chip[aria-selected='true'] { background: var(--hero); color: var(--hero-text); }
    .count { font-size: 11px; opacity: 0.7; }
    .search { min-height: 46px; padding: 0 16px; border-radius: 23px; border: 1px solid var(--border); background: var(--surface); font-size: 16px; outline: none; }
    .search:focus { border-color: var(--accent); }
    .hint { margin: -6px 4px 0; font-size: 12px; color: var(--muted); }
    .list { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); gap: 10px; }
    .note { border-radius: var(--radius-panel); padding: 14px 16px; display: flex; flex-direction: column; gap: 6px; text-decoration: none; color: var(--text); min-height: 110px; }
    .note.sealed { background: var(--hero); color: var(--hero-text); border-color: var(--hero); }
    .top { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }
    .title { font-size: 16px; font-weight: 500; display: flex; align-items: center; gap: 6px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .lk { flex-shrink: 0; color: var(--time); }
    .sealed .lk { color: var(--hero-time); }
    .pin { font-size: 11px; font-weight: 500; color: var(--accent); flex-shrink: 0; }
    .preview { font-size: 14px; line-height: 1.45; color: var(--muted); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; white-space: pre-line; }
    .sealed .preview { color: inherit; opacity: 0.75; }
    .date { margin-top: auto; font-size: 12px; color: var(--muted); }
    .sealed .date { color: inherit; opacity: 0.7; }
    .empty { color: var(--muted); font-size: 14px; line-height: 1.5; grid-column: 1 / -1; }
  `,
})
export class Notes {
  protected readonly store = inject(NotesStore);
  private readonly router = inject(Router);
  protected readonly query = signal('');
  protected readonly askUnlock = signal(false);
  protected readonly pendingLocked = signal(false);

  protected readonly filter = signal<'all' | NoteKind>('all');
  protected readonly filters: { id: 'all' | NoteKind; label: string }[] = [
    { id: 'all', label: 'All' }, { id: 'text', label: 'Notes' }, { id: 'checklist', label: 'Checklists' }, { id: 'passwords', label: 'Passwords' },
  ];
  protected readonly counts = computed(() => {
    const c: Record<string, number> = { all: 0, text: 0, checklist: 0, passwords: 0 };
    for (const n of this.store.notes()) { c['all']++; c[n.kind]++; }
    return c;
  });

  protected readonly visible = computed(() => {
    const f = this.filter();
    const q = this.query().trim().toLowerCase();
    return this.store.notes()
      .filter((n) => f === 'all' || n.kind === f)
      .filter((n) => !q || (n.readable && searchText(n).includes(q)));
  });
  protected readonly hiddenLocked = computed(() => this.store.notes().some((n) => n.locked && !n.readable));

  private pendingKind: NoteKind = 'text';

  protected async newNote(kind: NoteKind, locked: boolean): Promise<void> {
    if (locked && this.store.vault.state() !== 'unlocked') {
      this.pendingKind = kind;
      this.pendingLocked.set(true);
      this.askUnlock.set(true);
      return;
    }
    const id = await this.store.create(kind, locked);
    if (id) void this.router.navigate(['/notes', id]);
  }

  protected onUnlocked(): void {
    this.askUnlock.set(false);
    if (this.pendingLocked()) {
      this.pendingLocked.set(false);
      void this.newNote(this.pendingKind, true);
    }
  }

  protected untitled(n: NoteView): string {
    return n.kind === 'checklist' ? 'Untitled list' : n.kind === 'passwords' ? 'Passwords' : 'Untitled';
  }

  protected lockedName(n: NoteView): string {
    return n.kind === 'passwords' ? 'Locked passwords' : n.kind === 'checklist' ? 'Locked list' : 'Locked note';
  }

  /** Card preview. Never shows a password. */
  protected preview(n: NoteView): string {
    if (n.kind === 'checklist') {
      const items = n.items as CheckItem[];
      if (!items.length) return 'Empty list';
      const open = items.filter((i) => !i.done && i.text.trim()).slice(0, 3).map((i) => '○ ' + i.text);
      const done = items.filter((i) => i.done).length;
      return [`${done} of ${items.length} done`, ...open].join('\n');
    }
    if (n.kind === 'passwords') {
      const rows = n.items as LoginItem[];
      if (!rows.length) return 'No logins yet';
      const sites = rows.map((r) => r.site.trim()).filter(Boolean);
      return `${rows.length} ${rows.length === 1 ? 'login' : 'logins'}` + (sites.length ? ' · ' + sites.join(', ') : '');
    }
    return n.body || 'Empty note';
  }
}

/** What search looks at: titles, text, list items, websites and usernames — never passwords. */
function searchText(n: NoteView): string {
  const extra =
    n.kind === 'checklist' ? (n.items as CheckItem[]).map((i) => i.text)
    : n.kind === 'passwords' ? (n.items as LoginItem[]).flatMap((r) => [r.site, r.username])
    : [];
  return [n.title, n.body, ...extra].join('\n').toLowerCase();
}
