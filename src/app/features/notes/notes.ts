import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { NotesStore } from '../../core/notes.store';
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

      <div class="actions">
        <button type="button" class="btn primary" (click)="newNote(false)">New note</button>
        <button type="button" class="btn ghost" (click)="newNote(true)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
          New locked note
        </button>
      </div>

      <label for="search" class="sr-only">Search notes</label>
      <input id="search" class="search" type="search" placeholder="Search notes"
        [value]="query()" (input)="query.set($any($event.target).value)" />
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
                {{ n.readable ? (n.title || 'Untitled') : 'Locked note' }}
              </span>
              @if (n.pinned) { <span class="pin">Pinned</span> }
            </span>
            <span class="preview">{{ n.readable ? (n.body || 'Empty note') : 'Unlock to read' }}</span>
            <span class="date">{{ n.updatedAt | date: 'd MMM' }}</span>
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
    h1 { font-size: 32px; font-weight: 600; }
    .vault {
      min-height: 40px; padding: 0 14px; border-radius: 20px; border: 1px solid var(--border); background: var(--surface);
      display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600;
    }
    .vault.open { background: var(--hero); color: var(--hero-text); border-color: var(--hero); }
    .actions { display: flex; gap: 8px; flex-wrap: wrap; }
    .search { min-height: 46px; padding: 0 16px; border-radius: 23px; border: 1px solid var(--border); background: var(--surface); font-size: 16px; outline: none; }
    .search:focus { border-color: var(--accent); }
    .hint { margin: -6px 4px 0; font-size: 12px; color: var(--muted); }
    .list { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); gap: 10px; }
    .note { border-radius: var(--radius-panel); padding: 14px 16px; display: flex; flex-direction: column; gap: 6px; text-decoration: none; color: var(--text); min-height: 110px; }
    .note.sealed { background: var(--hero); color: var(--hero-text); border-color: var(--hero); }
    .top { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }
    .title { font-size: 16px; font-weight: 600; display: flex; align-items: center; gap: 6px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .lk { flex-shrink: 0; color: var(--time); }
    .sealed .lk { color: var(--hero-time); }
    .pin { font-size: 11px; font-weight: 600; color: var(--accent); flex-shrink: 0; }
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

  protected readonly visible = computed(() => {
    const q = this.query().trim().toLowerCase();
    if (!q) return this.store.notes();
    return this.store.notes().filter((n) => n.readable && (n.title + '\n' + n.body).toLowerCase().includes(q));
  });
  protected readonly hiddenLocked = computed(() => this.store.notes().some((n) => n.locked && !n.readable));

  protected async newNote(locked: boolean): Promise<void> {
    if (locked && this.store.vault.state() !== 'unlocked') {
      this.pendingLocked.set(true);
      this.askUnlock.set(true);
      return;
    }
    const id = await this.store.create(locked);
    if (id) void this.router.navigate(['/notes', id]);
  }

  protected onUnlocked(): void {
    this.askUnlock.set(false);
    if (this.pendingLocked()) {
      this.pendingLocked.set(false);
      void this.newNote(true);
    }
  }
}
