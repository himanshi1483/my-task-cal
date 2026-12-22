import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth';

/** Landing page for the "reset password" email link: the link signs the user in, then they set a new password. */
@Component({
  selector: 'app-reset-password',
  template: `
    <div class="wrap">
      <section class="hero panel">
        <span class="eyebrow">MyTasks</span>
        <h1 class="display">Set a new password</h1>
        @if (!auth.ready()) {
          <p>Checking your link…</p>
        } @else if (!auth.user()) {
          <p role="alert">This reset link has expired or was already used. Request a new one from the sign-in page.</p>
          <button type="button" class="btn hero-btn" (click)="router.navigate(['/login'])">Go to sign in</button>
        } @else {
          <form (submit)="$event.preventDefault(); save()">
            <label for="pw">New password</label>
            <input id="pw" type="password" autocomplete="new-password" minlength="8" required
              [value]="password()" (input)="password.set($any($event.target).value)" />
            <span class="hint">At least 8 characters.</span>
            @if (error()) { <p role="alert" class="err">{{ error() }}</p> }
            <button type="submit" class="btn hero-btn" [disabled]="!valid() || busy()">
              {{ busy() ? 'Saving…' : 'Save password' }}
            </button>
          </form>
        }
      </section>
    </div>
  `,
  styles: `
    .wrap { min-height: 100dvh; display: grid; place-items: center; padding: 20px; }
    .panel { width: min(420px, 100%); padding: 32px 24px; display: flex; flex-direction: column; gap: 14px; }
    h1 { font-size: 30px; font-weight: 600; }
    p { margin: 0; line-height: 1.5; }
    form { display: flex; flex-direction: column; gap: 8px; }
    label { font-size: 13px; font-weight: 600; opacity: 0.85; }
    input { min-height: 48px; padding: 0 14px; border-radius: 14px; border: 1px solid transparent; background: var(--hero-soft); color: inherit; font-size: 16px; outline: none; }
    input:focus { border-color: var(--hero-time); }
    .hint { font-size: 12px; opacity: 0.75; }
    .err { color: var(--hero-time); font-size: 14px; }
    .btn { margin-top: 10px; align-self: flex-start; }
  `,
})
export class ResetPassword {
  protected readonly auth = inject(AuthService);
  protected readonly router = inject(Router);
  protected readonly password = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly valid = computed(() => this.password().length >= 8);

  protected async save(): Promise<void> {
    if (!this.valid()) return;
    this.busy.set(true);
    const err = await this.auth.updatePassword(this.password());
    this.busy.set(false);
    if (err) this.error.set(err);
    else void this.router.navigate(['/today']);
  }
}
