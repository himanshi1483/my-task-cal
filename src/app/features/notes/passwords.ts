import { afterNextRender, Component, inject, Injector, model, signal } from '@angular/core';
import type { LoginItem } from '../../core/note-crypto';

const CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_=+?';

/** Cryptographically random password (rejection sampling, so every character is equally likely). */
export function generatePassword(length = 20): string {
  const out: string[] = [];
  const limit = 256 - (256 % CHARSET.length);
  while (out.length < length) {
    for (const b of crypto.getRandomValues(new Uint8Array(length * 2))) {
      if (b < limit && out.length < length) out.push(CHARSET[b % CHARSET.length]);
    }
  }
  return out.join('');
}

/** Turn "bank.com" or "https://bank.com/login" into a safe https link, or null if it doesn't look like a website. */
export function siteUrl(site: string): string | null {
  const s = site.trim();
  if (!s || /\s/.test(s)) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    return u.hostname.includes('.') && (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : null;
  } catch {
    return null;
  }
}

/** Password table: Website · Username · Password. Tap a row to see, copy or edit it. */
@Component({
  selector: 'app-passwords',
  template: `
    <div class="wrap">
      <table>
        <thead>
          <tr><th scope="col">Website</th><th scope="col">Username</th><th scope="col">Password</th></tr>
        </thead>
        <tbody>
          @for (r of items(); track r.id) {
            <tr class="row" [class.open]="openId() === r.id" tabindex="0" [attr.aria-expanded]="openId() === r.id"
              (click)="toggle(r.id)" (keydown.enter)="toggle(r.id)" (keydown.space)="$event.preventDefault(); toggle(r.id)">
              <td class="site">{{ r.site || 'New login' }}</td>
              <td>{{ r.username }}</td>
              <td class="mask">{{ r.password ? '••••••••' : '' }}</td>
            </tr>
            @if (openId() === r.id) {
              <tr class="edit">
                <td colspan="3">
                  <div class="form">
                    <label [for]="'s-' + r.id">Website</label>
                    <div class="field">
                      <input [id]="'s-' + r.id" [value]="r.site" placeholder="bank.com" autocomplete="off" inputmode="url"
                        (input)="set(r.id, 'site', $any($event.target).value)" />
                      @if (url(r.site); as href) {
                        <a class="mini" [href]="href" target="_blank" rel="noopener noreferrer" aria-label="Open website">Open</a>
                      }
                    </div>

                    <label [for]="'u-' + r.id">Username</label>
                    <div class="field">
                      <input [id]="'u-' + r.id" [value]="r.username" placeholder="Email or username" autocomplete="off"
                        autocapitalize="off" spellcheck="false" (input)="set(r.id, 'username', $any($event.target).value)" />
                      <button type="button" class="mini" (click)="copy(r.username, 'Username')" [disabled]="!r.username">Copy</button>
                    </div>

                    <label [for]="'p-' + r.id">Password</label>
                    <div class="field">
                      <input [id]="'p-' + r.id" class="pw" [type]="shown() === r.id ? 'text' : 'password'" [value]="r.password"
                        autocomplete="new-password" autocapitalize="off" spellcheck="false"
                        (input)="set(r.id, 'password', $any($event.target).value)" />
                      <button type="button" class="mini" (click)="shown.set(shown() === r.id ? null : r.id)">{{ shown() === r.id ? 'Hide' : 'Show' }}</button>
                      <button type="button" class="mini" (click)="copy(r.password, 'Password')" [disabled]="!r.password">Copy</button>
                    </div>

                    <div class="actions">
                      <button type="button" class="linkish" (click)="generate(r.id)">Generate strong password</button>
                      <span class="grow"></span>
                      <button type="button" class="linkish danger" (click)="remove(r.id)">{{ confirmDel() === r.id ? 'Tap again to delete' : 'Delete' }}</button>
                      <button type="button" class="btn primary sm" (click)="openId.set(null); shown.set(null)">Done</button>
                    </div>
                  </div>
                </td>
              </tr>
            }
          } @empty {
            <tr><td colspan="3" class="empty">No logins yet.</td></tr>
          }
        </tbody>
      </table>
    </div>
    <button type="button" class="add" (click)="add()">+ Add login</button>
    <p class="toast" role="status" aria-live="polite">{{ toast() }}</p>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 6px; }
    .wrap { border: 1px solid var(--border); border-radius: var(--radius-panel); overflow: hidden; background: var(--surface); }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 14px; }
    th {
      text-align: left; font-size: 11px; font-weight: 400; letter-spacing: 0.06em; text-transform: uppercase;
      color: var(--muted); padding: 10px 12px; border-bottom: 1px solid var(--border);
    }
    td { padding: 0 12px; height: 48px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border-bottom: 1px solid var(--border); }
    tbody tr:last-child td { border-bottom: none; }
    .row { cursor: pointer; }
    .row:hover, .row:focus-visible { background: color-mix(in srgb, var(--accent) 8%, transparent); outline: none; }
    .row.open { background: color-mix(in srgb, var(--accent) 12%, transparent); }
    .row.open td { border-bottom: none; }
    .site { font-weight: 400; }
    .mask { letter-spacing: 0.1em; color: var(--muted); }
    .edit td { height: auto; white-space: normal; padding: 4px 12px 14px; background: color-mix(in srgb, var(--accent) 12%, transparent); }
    .form { display: flex; flex-direction: column; gap: 4px; }
    label { font-size: 12px; font-weight: 400; color: var(--muted); margin-top: 6px; }
    .field { display: flex; gap: 6px; align-items: center; }
    .field input {
      flex: 1; min-width: 0; min-height: 44px; padding: 0 12px; border-radius: 12px; border: 1px solid var(--border);
      background: var(--surface); font-size: 16px; outline: none;
    }
    .field input:focus { border-color: var(--accent); }
    .pw { font-family: ui-monospace, 'SF Mono', Menlo, monospace; }
    .mini {
      min-height: 44px; padding: 0 12px; border-radius: 12px; border: 1px solid var(--border); background: var(--surface);
      font-size: 13px; font-weight: 400; color: var(--text); text-decoration: none; display: inline-flex; align-items: center;
    }
    .mini:disabled { opacity: 0.4; }
    .actions { display: flex; align-items: center; gap: 12px; margin-top: 10px; flex-wrap: wrap; }
    .grow { flex: 1; }
    .linkish { border: none; background: none; padding: 0; min-height: 36px; color: var(--accent); font-weight: 400; font-size: 13px; }
    .danger { color: var(--time); }
    .sm { min-height: 36px; padding: 0 16px; font-size: 14px; }
    .empty { color: var(--muted); text-align: center; }
    .add { align-self: flex-start; border: none; background: none; color: var(--accent); font-weight: 400; min-height: var(--tap); padding: 0; font-size: 15px; }
    .toast { margin: 0; min-height: 18px; font-size: 13px; color: var(--muted); }
  `,
})
export class Passwords {
  /** Two-way bound: updated synchronously, so fast typing never works from a stale list. */
  private readonly injector = inject(Injector);
  readonly items = model.required<LoginItem[]>();

  protected readonly openId = signal<string | null>(null);
  protected readonly shown = signal<string | null>(null);
  protected readonly confirmDel = signal<string | null>(null);
  protected readonly toast = signal('');
  protected readonly url = siteUrl;

  protected toggle(id: string): void {
    this.openId.set(this.openId() === id ? null : id);
    this.shown.set(null);
  }

  protected set(id: string, field: 'site' | 'username' | 'password', value: string): void {
    this.items.set(this.items().map((r) => (r.id === id ? { ...r, [field]: value } : r)));
  }

  protected add(): void {
    const row: LoginItem = { id: crypto.randomUUID(), site: '', username: '', password: '' };
    this.items.set([...this.items(), row]);
    this.openId.set(row.id);
    this.focusAfterRender('s-' + row.id);
  }

  protected generate(id: string): void {
    this.set(id, 'password', generatePassword());
    this.shown.set(id);
    this.say('New password generated');
  }

  protected remove(id: string): void {
    if (this.confirmDel() !== id) {
      this.confirmDel.set(id);
      setTimeout(() => this.confirmDel() === id && this.confirmDel.set(null), 4000);
      return;
    }
    this.confirmDel.set(null);
    this.openId.set(null);
    this.items.set(this.items().filter((r) => r.id !== id));
  }

  protected async copy(value: string, what: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      this.say(`${what} copied`);
    } catch {
      this.say(`Couldn't copy — select and copy it instead`);
    }
  }

  private say(msg: string): void {
    this.toast.set(msg);
    setTimeout(() => this.toast() === msg && this.toast.set(''), 2500);
  }

  /** Focus a field once the new row is actually on screen. */
  private focusAfterRender(id: string): void {
    afterNextRender(() => document.getElementById(id)?.focus(), { injector: this.injector });
  }
}
