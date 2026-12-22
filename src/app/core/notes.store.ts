import { computed, effect, inject, Injectable, signal } from '@angular/core';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { AuthService } from './auth';
import { decryptNote, encryptNote, NoteContent, NoteItem, NoteKind, noteAad } from './note-crypto';
import { NoteVault } from './note-vault';
import { SupabaseService } from './supabase';

/** Row in mytasks.notes */
export interface NoteRow {
  id: string;
  user_id: string;
  title: string | null;
  body: string | null;
  kind: NoteKind;
  items: NoteItem[] | null;
  locked: boolean;
  enc_payload: string | null;
  enc_iv: string | null;
  pinned: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

/** What the UI shows. For a locked note, title/body are only filled while the vault is unlocked. */
export interface NoteView {
  id: string;
  locked: boolean;
  kind: NoteKind;
  readable: boolean;
  title: string;
  body: string;
  items: NoteItem[];
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

@Injectable({ providedIn: 'root' })
export class NotesStore {
  private readonly sb = inject(SupabaseService).client;
  private readonly auth = inject(AuthService);
  readonly vault = inject(NoteVault);
  private channel: RealtimeChannel | null = null;

  private readonly rows = signal<NoteRow[]>([]);
  /** Decrypted locked notes, in memory only; cleared the moment the vault locks. */
  private readonly plain = signal<Map<string, NoteContent>>(new Map());
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly notes = computed<NoteView[]>(() => {
    const plain = this.plain();
    return this.rows()
      .filter((r) => !r.deleted_at)
      .map((r) => {
        const p = r.locked ? plain.get(r.id) : { title: r.title ?? '', body: r.body ?? '', items: r.items ?? [] };
        return {
          id: r.id, kind: r.kind ?? 'text', locked: r.locked, readable: !!p,
          title: p?.title ?? '', body: p?.body ?? '', items: p?.items ?? [], pinned: r.pinned, createdAt: r.created_at, updatedAt: r.updated_at,
        };
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
  });

  constructor() {
    effect(() => {
      const user = this.auth.user();
      if (user) void this.load(user.id);
      else this.reset();
    });
    // Unlock → decrypt every locked note into memory; lock → forget them all.
    effect(() => {
      const key = this.vault.cryptoKey();
      if (key) void this.decryptAll(key);
      else this.plain.set(new Map());
    });
  }

  note(id: string): NoteView | undefined {
    return this.notes().find((n) => n.id === id);
  }

  /** Create an empty note; locked notes need the vault unlocked. Password notes are always locked. Returns the new id. */
  async create(kind: NoteKind, locked: boolean): Promise<string | null> {
    if (kind === 'passwords') locked = true;
    const user = this.auth.user();
    if (!user) return null;
    const id = crypto.randomUUID();
    let row: Partial<NoteRow>;
    if (locked) {
      const key = this.vault.cryptoKey();
      if (!key) return null;
      const empty: NoteContent = { title: '', body: '', items: [] };
      const e = await encryptNote(key, empty, noteAad(user.id, id));
      row = { id, user_id: user.id, kind, locked: true, enc_payload: e.payload, enc_iv: e.iv, title: null, body: null, items: null };
      this.setPlain(id, empty);
    } else {
      row = { id, user_id: user.id, kind, locked: false, title: '', body: '', items: kind === 'checklist' ? [] : null };
    }
    const now = new Date().toISOString();
    this.upsertRow({ pinned: false, created_at: now, updated_at: now, deleted_at: null, enc_payload: null, enc_iv: null, title: null, body: null, items: null, ...row } as NoteRow);
    const { error } = await this.sb.from('notes').insert(row);
    if (error) return this.fail(error.message);
    return id;
  }

  /** Save content. Locked notes are encrypted here, in the browser, before anything is sent. */
  async save(id: string, content: NoteContent, locked: boolean): Promise<void> {
    const user = this.auth.user();
    const prev = this.rows().find((r) => r.id === id);
    if (!user || !prev) return;
    if (prev.kind === 'passwords') locked = true; // never store passwords unencrypted
    let patch: Partial<NoteRow>;
    if (locked) {
      const key = this.vault.cryptoKey();
      if (!key) return void this.fail('Unlock your locked notes first.');
      const e = await encryptNote(key, content, noteAad(user.id, id));
      patch = { locked: true, title: null, body: null, items: null, enc_payload: e.payload, enc_iv: e.iv };
      this.setPlain(id, content);
    } else {
      patch = { locked: false, title: content.title, body: content.body, items: prev.kind === 'checklist' ? (content.items ?? []) : null, enc_payload: null, enc_iv: null };
      this.dropPlain(id);
    }
    this.upsertRow({ ...prev, ...patch, updated_at: new Date().toISOString() });
    const { error } = await this.sb.from('notes').update(patch).eq('id', id);
    if (error) {
      this.upsertRow(prev);
      this.fail(error.message);
    }
  }

  async setPinned(id: string, pinned: boolean): Promise<void> {
    const prev = this.rows().find((r) => r.id === id);
    if (!prev) return;
    this.upsertRow({ ...prev, pinned });
    const { error } = await this.sb.from('notes').update({ pinned }).eq('id', id);
    if (error) this.fail(error.message);
  }

  async delete(id: string): Promise<void> {
    const prev = this.rows().find((r) => r.id === id);
    if (!prev) return;
    this.upsertRow({ ...prev, deleted_at: new Date().toISOString() });
    this.dropPlain(id);
    const { error } = await this.sb.from('notes').update({ deleted_at: new Date().toISOString() }).eq('id', id);
    if (error) this.fail(error.message);
  }

  // ---------- internals ----------

  /** Plain notes left empty (e.g. the app was closed right after tapping New) are removed after 10 minutes. */
  private async removeAbandoned(): Promise<void> {
    const cutoff = Date.now() - 10 * 60_000;
    const stale = this.rows().filter(
      (r) => !r.locked && !r.deleted_at && Date.parse(r.updated_at) < cutoff && isEmptyContent({ title: r.title ?? '', body: r.body ?? '', items: r.items ?? [] }),
    );
    for (const r of stale) await this.delete(r.id);
  }

  private async load(userId: string): Promise<void> {
    this.loading.set(true);
    const { data, error } = await this.sb.from('notes').select('*').is('deleted_at', null);
    if (error) this.fail(error.message);
    this.rows.set((data ?? []) as NoteRow[]);
    this.loading.set(false);
    void this.removeAbandoned();
    const key = this.vault.cryptoKey();
    if (key) await this.decryptAll(key);
    this.channel?.unsubscribe();
    this.channel = this.sb
      .channel(`mytasks-notes:${userId}`)
      .on('postgres_changes', { event: '*', schema: 'mytasks', table: 'notes', filter: `user_id=eq.${userId}` }, (p) => {
        const row = (p.eventType === 'DELETE' ? p.old : p.new) as NoteRow;
        if (p.eventType === 'DELETE') this.rows.update((all) => all.filter((r) => r.id !== row.id));
        else {
          this.upsertRow(row);
          const k = this.vault.cryptoKey();
          if (row.locked && k) void this.decryptOne(k, row);
        }
      })
      .subscribe();
  }

  private async decryptAll(key: CryptoKey): Promise<void> {
    await Promise.all(this.rows().filter((r) => r.locked && !r.deleted_at).map((r) => this.decryptOne(key, r)));
  }

  private async decryptOne(key: CryptoKey, r: NoteRow): Promise<void> {
    if (!r.enc_payload || !r.enc_iv) return;
    try {
      this.setPlain(r.id, await decryptNote(key, r.enc_payload, r.enc_iv, noteAad(r.user_id, r.id)));
    } catch {
      console.error('[NotesStore] could not decrypt note', r.id);
    }
  }

  private setPlain(id: string, c: NoteContent): void {
    if (!this.vault.cryptoKey()) return; // never keep plaintext while locked
    this.plain.update((m) => new Map(m).set(id, c));
  }

  private dropPlain(id: string): void {
    this.plain.update((m) => {
      const n = new Map(m);
      n.delete(id);
      return n;
    });
  }

  private upsertRow(row: NoteRow): void {
    this.rows.update((all) => [...all.filter((r) => r.id !== row.id), row]);
  }

  private reset(): void {
    this.channel?.unsubscribe();
    this.channel = null;
    this.rows.set([]);
    this.plain.set(new Map());
  }

  private fail(message: string): null {
    console.error('[NotesStore]', message);
    this.error.set(message);
    return null;
  }
}

/** True when a note has nothing worth keeping: no title, no text, no list item or login with content. */
export function isEmptyContent(c: NoteContent): boolean {
  const filled = (c.items ?? []).some((i) =>
    'text' in i ? i.text.trim() !== '' : [i.site, i.username, i.password].some((v) => v.trim() !== ''),
  );
  return !c.title.trim() && !c.body.trim() && !filled;
}
