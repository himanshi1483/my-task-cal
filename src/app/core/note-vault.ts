import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { AuthService } from './auth';
import { checkVerifier, deriveKey, KDF_ITERATIONS, makeVerifier, randomBytes, toB64 } from './note-crypto';
import { SupabaseService } from './supabase';

interface NoteKeysRow {
  user_id: string;
  kdf_iterations: number;
  salt: string;
  verifier: string;
  verifier_iv: string;
}

export type VaultState = 'loading' | 'not-set-up' | 'locked' | 'unlocked';

const IDLE_LOCK_MS = 5 * 60_000; // lock after 5 minutes without interaction
const HIDDEN_LOCK_MS = 60_000; // lock if the app stays in the background for a minute

/**
 * Holds the locked-notes key in memory only (never stored, never sent).
 * Locks itself after inactivity, when the app is backgrounded, and on sign-out.
 */
@Injectable({ providedIn: 'root' })
export class NoteVault {
  private readonly sb = inject(SupabaseService).client;
  private readonly auth = inject(AuthService);

  private readonly settings = signal<NoteKeysRow | null | undefined>(undefined);
  private readonly key = signal<CryptoKey | null>(null);
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private hiddenTimer: ReturnType<typeof setTimeout> | null = null;

  readonly state = computed<VaultState>(() => {
    if (this.settings() === undefined) return 'loading';
    if (this.settings() === null) return 'not-set-up';
    return this.key() ? 'unlocked' : 'locked';
  });
  /** The in-memory key, or null while locked. */
  readonly cryptoKey = this.key.asReadonly();

  constructor() {
    effect(() => {
      const user = this.auth.user();
      this.lock();
      if (user) void this.loadSettings();
      else this.settings.set(undefined);
    });
    const bump = () => this.armIdleTimer();
    for (const ev of ['pointerdown', 'keydown', 'scroll'] as const) addEventListener(ev, bump, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (this.hiddenTimer) clearTimeout(this.hiddenTimer);
      if (document.visibilityState === 'hidden' && this.key()) {
        this.hiddenTimer = setTimeout(() => this.lock(), HIDDEN_LOCK_MS);
      }
    });
  }

  private async loadSettings(): Promise<void> {
    const { data, error } = await this.sb.from('note_keys').select('*').maybeSingle();
    if (error) console.error('[NoteVault]', error.message);
    this.settings.set((data as NoteKeysRow | null) ?? null);
  }

  /** First-time setup: create the salt and verifier for a new passphrase, and unlock. */
  async setUp(passphrase: string): Promise<string | null> {
    const user = this.auth.user();
    if (!user) return 'Not signed in.';
    const salt = toB64(randomBytes(16));
    const key = await deriveKey(passphrase, salt, KDF_ITERATIONS);
    const v = await makeVerifier(key, user.id);
    const row = { user_id: user.id, kdf_iterations: KDF_ITERATIONS, salt, verifier: v.payload, verifier_iv: v.iv };
    const { error } = await this.sb.from('note_keys').insert(row);
    if (error) return error.message.includes('duplicate') ? 'A passphrase is already set up. Unlock instead.' : error.message;
    this.settings.set(row);
    this.key.set(key);
    this.armIdleTimer();
    return null;
  }

  /** Returns true if the passphrase was right. */
  async unlock(passphrase: string): Promise<boolean> {
    const s = this.settings();
    const user = this.auth.user();
    if (!s || !user) return false;
    const key = await deriveKey(passphrase, s.salt, s.kdf_iterations);
    if (!(await checkVerifier(key, user.id, s.verifier, s.verifier_iv))) return false;
    this.key.set(key);
    this.armIdleTimer();
    return true;
  }

  lock(): void {
    this.key.set(null);
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }

  private armIdleTimer(): void {
    if (!this.key()) return;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.lock(), IDLE_LOCK_MS);
  }
}
