import { Component, computed, inject, output, signal } from '@angular/core';
import { NoteVault } from '../../core/note-vault';

/** Passphrase sheet: first-time setup (with the "can't be recovered" warning) or unlock. */
@Component({
  selector: 'app-vault-sheet',
  template: `
    <div class="scrim" (click)="closed.emit()"></div>
    <section class="sheet card" role="dialog" aria-modal="true" aria-labelledby="vault-h">
      <span class="lock" aria-hidden="true">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
      </span>
      @if (setup()) {
        <h2 id="vault-h" class="display">Set a passphrase for locked notes</h2>
        <p class="muted">Locked notes are encrypted on this device before they're saved. Use a passphrase you don't use anywhere else — four or more random words work well.</p>
      } @else {
        <h2 id="vault-h" class="display">Unlock locked notes</h2>
      }
      <form (submit)="$event.preventDefault(); submit()">
        <label for="pp">Passphrase</label>
        <input id="pp" [type]="show() ? 'text' : 'password'" autocomplete="off" autocapitalize="off" spellcheck="false"
          [value]="pass()" (input)="pass.set($any($event.target).value)" autofocus />
        @if (setup()) {
          <label for="pp2">Type it again</label>
          <input id="pp2" [type]="show() ? 'text' : 'password'" autocomplete="off" autocapitalize="off" spellcheck="false"
            [value]="pass2()" (input)="pass2.set($any($event.target).value)" />
          <span class="strength" [class.ok]="strong()">{{ strengthLabel() }}</span>
          <label class="ack">
            <input type="checkbox" [checked]="ack()" (change)="ack.set($any($event.target).checked)" />
            <span>I understand: <strong>if I forget this passphrase, my locked notes can't be recovered</strong> — by anyone.</span>
          </label>
        }
        <label class="ack small">
          <input type="checkbox" [checked]="show()" (change)="show.set($any($event.target).checked)" /> <span>Show passphrase</span>
        </label>
        @if (error()) { <p role="alert" class="err">{{ error() }}</p> }
        <div class="actions">
          <button type="button" class="btn ghost" (click)="closed.emit()">Cancel</button>
          <button type="submit" class="btn primary" [disabled]="!canSubmit() || busy()">
            {{ busy() ? (setup() ? 'Setting up…' : 'Unlocking…') : (setup() ? 'Create & unlock' : 'Unlock') }}
          </button>
        </div>
      </form>
    </section>
  `,
  styles: `
    .scrim { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.45); z-index: 30; }
    .sheet {
      position: fixed; left: 50%; bottom: calc(16px + env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 31;
      width: min(460px, calc(100% - 32px)); max-height: calc(100dvh - 32px); overflow-y: auto; border-radius: var(--radius-card);
      padding: 22px; display: flex; flex-direction: column; gap: 10px; box-shadow: 0 12px 40px rgba(0, 0, 0, 0.3);
    }
    .lock { width: 44px; height: 44px; border-radius: 22px; display: flex; align-items: center; justify-content: center; background: var(--hero); color: var(--hero-time); }
    h2 { font-size: 20px; font-weight: 500; }
    .muted { margin: 0; color: var(--muted); font-size: 14px; line-height: 1.5; }
    form { display: flex; flex-direction: column; gap: 8px; }
    label { font-size: 13px; font-weight: 500; }
    input:not([type='checkbox']) { min-height: 48px; padding: 0 14px; border-radius: 14px; border: 1px solid var(--border); background: var(--bg); font-size: 16px; outline: none; }
    input:not([type='checkbox']):focus { border-color: var(--accent); }
    .strength { font-size: 12px; color: var(--time); }
    .strength.ok { color: var(--muted); }
    .ack { display: flex; gap: 10px; align-items: flex-start; font-weight: 400; font-size: 14px; line-height: 1.45; margin-top: 4px; }
    .ack input { width: 20px; height: 20px; margin-top: 1px; flex-shrink: 0; accent-color: var(--accent); }
    .ack strong { font-weight: 500; }
    .small { font-size: 13px; }
    .err { margin: 0; color: var(--time); font-size: 14px; }
    .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; }
  `,
})
export class VaultSheet {
  readonly closed = output<void>();
  readonly unlocked = output<void>();

  private readonly vault = inject(NoteVault);
  protected readonly setup = computed(() => this.vault.state() === 'not-set-up');
  protected readonly pass = signal('');
  protected readonly pass2 = signal('');
  protected readonly ack = signal(false);
  protected readonly show = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly strong = computed(() => {
    const p = this.pass();
    return p.length >= 12 || p.trim().split(/\s+/).length >= 4;
  });
  protected readonly strengthLabel = computed(() =>
    !this.pass() ? 'At least 12 characters, or 4+ words.' : this.strong() ? 'Good length.' : 'Too short — use 12+ characters or 4+ words.',
  );
  protected readonly canSubmit = computed(() =>
    this.setup() ? this.strong() && this.pass() === this.pass2() && this.ack() : this.pass().length > 0,
  );

  protected async submit(): Promise<void> {
    if (!this.canSubmit()) {
      if (this.setup() && this.pass() !== this.pass2()) this.error.set("The two passphrases don't match.");
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    // let the button repaint before the (deliberately slow) key derivation
    await new Promise((r) => setTimeout(r, 30));
    try {
      if (this.setup()) {
        const err = await this.vault.setUp(this.pass());
        if (err) return void this.error.set(err);
      } else if (!(await this.vault.unlock(this.pass()))) {
        return void this.error.set('Wrong passphrase.');
      }
      this.pass.set('');
      this.pass2.set('');
      this.unlocked.emit();
    } finally {
      this.busy.set(false);
    }
  }
}
