import { Component, computed, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import type { CheckItem, LoginItem, NoteItem } from '../../core/note-crypto';
import { isEmptyContent, NotesStore } from '../../core/notes.store';
import { Checklist } from './checklist';
import { Passwords } from './passwords';
import { VaultSheet } from './vault-sheet';

/** Edit a note. Autosaves; locked notes are encrypted on this device before each save. Route: /notes/:id */
@Component({
  selector: 'app-note-editor',
  imports: [DatePipe, VaultSheet, Checklist, Passwords],
  template: `
    <div class="page">
      <div class="bar">
        <button type="button" class="link" (click)="back()">‹ Notes</button>
        <span class="status" aria-live="polite">{{ status() }}</span>
        <div class="tools">
          <button type="button" class="tool" [attr.aria-pressed]="pinned()" (click)="togglePin()" aria-label="Pin note">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5M9 3h6l-1 6 4 3v2H6v-2l4-3z" /></svg>
          </button>
          @if (kind() === 'passwords') {
            <span class="tool on" role="img" aria-label="Always encrypted">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
            </span>
          } @else {
          <button type="button" class="tool" [class.on]="locked()" [attr.aria-pressed]="locked()" (click)="toggleLock()"
            [attr.aria-label]="locked() ? 'Locked — tap to save as a plain note' : 'Lock (encrypt) this note'">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2" /><path [attr.d]="locked() ? 'M8 11V7a4 4 0 0 1 8 0v4' : 'M8 11V7a4 4 0 0 1 7.5-2'" /></svg>
          </button>
          }
        </div>
      </div>

      @if (!note()) {
        <p class="muted">This note isn't available.</p>
      } @else if (sealed()) {
        <section class="hero sealed-panel">
          <h1 class="display">{{ kind() === 'passwords' ? 'Locked passwords' : 'Locked note' }}</h1>
          <p>This note is encrypted. Unlock to read or edit it.</p>
          <button type="button" class="btn hero-btn" (click)="askUnlock.set(true)">Unlock</button>
        </section>
      } @else {
        @if (locked()) {
          <p class="enc">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
            {{ kind() === 'passwords' ? 'Passwords are always end-to-end encrypted.' : 'End-to-end encrypted. Only readable with your passphrase.' }}
          </p>
        }
        <label for="nt" class="sr-only">Title</label>
        <input id="nt" class="title display" placeholder="Title" autocomplete="off" [value]="title()" (input)="edit('title', $any($event.target).value)" />
        @switch (kind()) {
          @case ('checklist') { <app-checklist [items]="checks()" (itemsChange)="setItems($event)" /> }
          @case ('passwords') { <app-passwords [items]="logins()" (itemsChange)="setItems($event)" /> }
          @default {
            <label for="nb" class="sr-only">Note</label>
            <textarea id="nb" class="body" placeholder="Write anything…" [value]="body()" (input)="edit('body', $any($event.target).value)"></textarea>
          }
        }
        @if (confirmUnlock()) {
          <div class="warn card" role="alertdialog" aria-labelledby="w-h">
            <p id="w-h"><strong>Save as a plain note?</strong> It will no longer be encrypted.</p>
            <div class="row">
              <button type="button" class="btn ghost" (click)="confirmUnlock.set(false)">Keep locked</button>
              <button type="button" class="btn primary" (click)="makePlain()">Save as plain</button>
            </div>
          </div>
        }
        <footer class="foot">
          <p class="stamp">
            Created {{ note()!.createdAt | date: 'EEE d MMM y, h:mm a' }}
            @if (edited()) { <br />Edited {{ note()!.updatedAt | date: 'EEE d MMM y, h:mm a' }} }
          </p>
        <button type="button" class="btn ghost danger" (click)="remove()">{{ confirmDelete() ? 'Tap again to delete' : 'Delete note' }}</button>
        </footer>
      }
    </div>

    @if (askUnlock()) {
      <app-vault-sheet (closed)="askUnlock.set(false); lockAfterUnlock.set(false)" (unlocked)="onUnlocked()" />
    }
  `,
  styles: `
    :host { display: block; max-width: 760px; margin: 0 auto; }
    .page { padding: 12px 16px 24px; display: flex; flex-direction: column; gap: 12px; min-height: calc(100dvh - var(--nav-h)); }
    .bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .link { border: none; background: none; min-height: var(--tap); font-weight: 400; color: var(--accent); padding: 0; }
    .status { font-size: 12px; color: var(--muted); }
    .tools { display: flex; gap: 6px; }
    .tool { width: var(--tap); height: var(--tap); border-radius: 22px; border: 1px solid var(--border); background: var(--surface); display: flex; align-items: center; justify-content: center; }
    .tool[aria-pressed='true'] { color: var(--accent); border-color: var(--accent); }
    .tool.on { background: var(--hero); color: var(--hero-time); border-color: var(--hero); }
    .enc { margin: 0; display: flex; gap: 6px; align-items: center; font-size: 13px; color: var(--muted); }
    .title { border: none; outline: none; background: transparent; font-size: 28px; font-weight: 400; padding: 0; width: 100%; }
    .body { flex: 1; min-height: 50vh; border: none; outline: none; background: transparent; resize: none; font-size: 16px; line-height: 1.6; padding: 0; }
    .sealed-panel { padding: 24px; display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
    .sealed-panel h1 { font-size: 26px; font-weight: 400; }
    .sealed-panel p, .muted { margin: 0; opacity: 0.85; }
    .warn { border-radius: var(--radius-panel); padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }
    .warn p { margin: 0; font-size: 14px; }
    .warn strong { font-weight: 400; }
    .row { display: flex; gap: 8px; justify-content: flex-end; }
    .foot { margin-top: auto; display: flex; flex-direction: column; gap: 10px; align-items: flex-start; padding-top: 16px; }
    .stamp { margin: 0; font-size: 12px; line-height: 1.6; color: var(--muted); }
    .danger { color: var(--time); }
  `,
})
export class NoteEditor {
  readonly id = input.required<string>();
  private readonly store = inject(NotesStore);
  private readonly router = inject(Router);

  protected readonly note = computed(() => this.store.note(this.id()));
  /** Locked and the vault is locked: content not available */
  protected readonly sealed = computed(() => !!this.note()?.locked && !this.note()?.readable);

  /** Show 'Edited' only when it differs from creation by more than a minute */
  protected readonly edited = computed(() => {
    const n = this.note();
    return !!n && Date.parse(n.updatedAt) - Date.parse(n.createdAt) > 60_000;
  });
  protected readonly kind = computed(() => this.note()?.kind ?? 'text');
  protected readonly title = signal('');
  protected readonly body = signal('');
  protected readonly items = signal<NoteItem[]>([]);
  protected readonly checks = computed(() => this.items() as CheckItem[]);
  protected readonly logins = computed(() => this.items() as LoginItem[]);
  protected readonly locked = signal(false);
  protected readonly pinned = signal(false);
  protected readonly status = signal('');
  protected readonly askUnlock = signal(false);
  protected readonly lockAfterUnlock = signal(false);
  protected readonly confirmUnlock = signal(false);
  protected readonly confirmDelete = signal(false);

  private loadedFor: string | null = null;
  private leaving = false;
  private dirty = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    // Load once the note is readable (after unlock, for locked notes)
    effect(() => {
      const n = this.note();
      if (!n) return;
      this.locked.set(n.locked);
      this.pinned.set(n.pinned);
      if (!n.readable || this.loadedFor === n.id) return;
      this.loadedFor = n.id;
      this.title.set(n.title);
      this.body.set(n.body);
      this.items.set(n.items);
    });
    // After an auto-lock, reload the content when the note is unlocked again
    effect(() => {
      if (this.sealed()) this.loadedFor = null;
    });
    // Save immediately when the app goes to the background (before any background auto-lock)
    const onHide = () => document.visibilityState === 'hidden' && void this.flush();
    document.addEventListener('visibilitychange', onHide);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('visibilitychange', onHide);
      void this.leave();
    });
  }

  protected edit(field: 'title' | 'body', value: string): void {
    (field === 'title' ? this.title : this.body).set(value);
    this.touch();
  }

  protected setItems(items: NoteItem[]): void {
    this.items.set(items);
    this.touch();
  }

  private touch(): void {
    this.dirty = true;
    this.status.set('Editing…');
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), 600);
  }

  private async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.dirty || this.sealed()) return;
    this.dirty = false;
    this.status.set(this.locked() ? 'Encrypting…' : 'Saving…');
    await this.store.save(this.id(), { title: this.title(), body: this.body(), items: this.items() }, this.locked());
    this.status.set(this.locked() ? 'Encrypted & saved' : 'Saved');
  }

  protected toggleLock(): void {
    if (this.kind() === 'passwords') return;
    if (this.locked()) {
      if (!this.sealed()) this.confirmUnlock.set(true);
      return;
    }
    if (this.store.vault.state() !== 'unlocked') {
      this.lockAfterUnlock.set(true);
      this.askUnlock.set(true);
      return;
    }
    void this.applyLock(true);
  }

  protected makePlain(): void {
    this.confirmUnlock.set(false);
    void this.applyLock(false);
  }

  private async applyLock(lock: boolean): Promise<void> {
    this.locked.set(lock);
    this.dirty = true;
    await this.flush();
  }

  protected onUnlocked(): void {
    this.askUnlock.set(false);
    if (this.lockAfterUnlock()) {
      this.lockAfterUnlock.set(false);
      void this.applyLock(true);
    }
  }

  protected togglePin(): void {
    this.pinned.update((p) => !p);
    void this.store.setPinned(this.id(), this.pinned());
  }

  protected async remove(): Promise<void> {
    if (!this.confirmDelete()) {
      this.confirmDelete.set(true);
      setTimeout(() => this.confirmDelete.set(false), 4000);
      return;
    }
    if (this.timer) clearTimeout(this.timer);
    this.dirty = false;
    this.leaving = true;
    await this.store.delete(this.id());
    this.back();
  }

  protected back(): void {
    void this.router.navigate(['/notes']); // leaving the page saves, or deletes the note if it's empty
  }

  /** Save, or delete the note if nothing was written. Only judged when its content was loaded (not while sealed). */
  private async leave(): Promise<void> {
    if (this.leaving) return;
    this.leaving = true;
    const n = this.note();
    if (n && this.loadedFor === n.id && !this.sealed() && isEmptyContent({ title: this.title(), body: this.body(), items: this.items() })) {
      if (this.timer) clearTimeout(this.timer);
      this.dirty = false;
      await this.store.delete(n.id);
      return;
    }
    await this.flush();
  }
}
