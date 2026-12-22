import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth';

type Mode = 'signin' | 'signup' | 'reset';

@Component({
  selector: 'app-login',
  template: `
    <div class="wrap">
      <section class="hero panel">
        <img class="logo" src="logo.svg" alt="" width="56" height="56" />
        <span class="eyebrow">Your days, your way</span>
        <h1 class="big-number">MyTasks</h1>

        @if (sent(); as msg) {
          <p class="note" role="status">{{ msg }}</p>
          <button type="button" class="link" (click)="switch('signin')">Back to sign in</button>
        } @else {
          <h2 class="display">{{ heading() }}</h2>
          <form (submit)="$event.preventDefault(); submit()" novalidate>
            <label for="email">Email</label>
            <input id="email" type="email" inputmode="email" autocomplete="email" required
              [value]="email()" (input)="email.set($any($event.target).value)" />

            @if (mode() !== 'reset') {
              <label for="password">Password</label>
              <div class="pw">
                <input id="password" [type]="showPw() ? 'text' : 'password'" required minlength="8"
                  [attr.autocomplete]="mode() === 'signup' ? 'new-password' : 'current-password'"
                  [value]="password()" (input)="password.set($any($event.target).value)" />
                <button type="button" class="show" (click)="showPw.set(!showPw())"
                  [attr.aria-label]="showPw() ? 'Hide password' : 'Show password'" [attr.aria-pressed]="showPw()">
                  {{ showPw() ? 'Hide' : 'Show' }}
                </button>
              </div>
              @if (mode() === 'signup') { <span class="hint">At least 8 characters.</span> }
            }

            @if (error()) { <p role="alert" class="err">{{ error() }}</p> }

            <button type="submit" class="btn hero-btn" [disabled]="!canSubmit() || busy()">
              {{ busy() ? 'Please wait…' : cta() }}
            </button>
          </form>

          <div class="alt">
            @switch (mode()) {
              @case ('signin') {
                <button type="button" class="link" (click)="switch('reset')">Forgot password?</button>
                <button type="button" class="link" (click)="switch('signup')">Create an account</button>
              }
              @case ('signup') { <button type="button" class="link" (click)="switch('signin')">I already have an account</button> }
              @case ('reset') { <button type="button" class="link" (click)="switch('signin')">Back to sign in</button> }
            }
          </div>
        }
      </section>
    </div>
  `,
  styles: `
    .logo { display: block; width: 56px; height: 56px; margin-bottom: 14px; }
    .wrap { min-height: 100dvh; display: grid; place-items: center; padding: 20px; }
    .panel { width: min(420px, 100%); padding: 32px 24px 24px; display: flex; flex-direction: column; gap: 14px; }
    h1 { font-size: 56px; }
    h2 { font-size: 20px; font-weight: 400; margin-top: 4px; }
    form { display: flex; flex-direction: column; gap: 8px; }
    label { font-size: 13px; font-weight: 400; opacity: 0.85; margin-top: 6px; }
    input {
      min-height: 48px; padding: 0 14px; border-radius: 14px; border: 1px solid transparent;
      background: var(--hero-soft); color: inherit; font-size: 16px; outline: none; width: 100%;
    }
    input:focus { border-color: var(--hero-time); }
    .pw { position: relative; }
    .pw input { padding-right: 72px; }
    .show {
      position: absolute; right: 4px; top: 4px; height: 40px; padding: 0 12px; border: none; border-radius: 10px;
      background: transparent; color: var(--hero-time); font-weight: 400; font-size: 14px;
    }
    .hint { font-size: 12px; opacity: 0.75; }
    .btn { margin-top: 12px; }
    .err { margin: 4px 0 0; color: var(--hero-time); font-size: 14px; }
    .note { margin: 0; font-size: 16px; line-height: 1.5; }
    .alt { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
    .link {
      min-height: var(--tap); padding: 0; border: none; background: none; color: var(--hero-time);
      font-weight: 400; font-size: 14px; align-self: flex-start;
    }
  `,
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly mode = signal<Mode>('signin');
  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly showPw = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly sent = signal<string | null>(null);

  protected readonly heading = computed(
    () => ({ signin: 'Sign in', signup: 'Create your account', reset: 'Reset your password' })[this.mode()],
  );
  protected readonly cta = computed(
    () => ({ signin: 'Sign in', signup: 'Create account', reset: 'Send reset link' })[this.mode()],
  );
  protected readonly canSubmit = computed(() => {
    const okEmail = /^\S+@\S+\.\S+$/.test(this.email().trim());
    if (this.mode() === 'reset') return okEmail;
    return okEmail && this.password().length >= (this.mode() === 'signup' ? 8 : 1);
  });

  protected switch(mode: Mode): void {
    this.mode.set(mode);
    this.error.set(null);
    this.sent.set(null);
  }

  protected async submit(): Promise<void> {
    if (!this.canSubmit()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      switch (this.mode()) {
        case 'signin': {
          const err = await this.auth.signIn(this.email(), this.password());
          if (err) this.error.set(err);
          else void this.router.navigate(['/today']);
          break;
        }
        case 'signup': {
          const res = await this.auth.signUp(this.email(), this.password());
          if (res === 'signed-in') void this.router.navigate(['/today']);
          else if (res === 'confirm-email') this.sent.set(`We sent a confirmation link to ${this.email().trim()}. Open it on this device, then sign in. (Can't find it? Check spam.)`);
          else this.error.set(res);
          break;
        }
        case 'reset': {
          const err = await this.auth.sendPasswordReset(this.email());
          if (err) this.error.set(err);
          else this.sent.set(`If ${this.email().trim()} has an account, a reset link is on its way. It can take a minute — check spam too.`);
          break;
        }
      }
    } catch {
      this.error.set('Could not reach the server. Check your connection and try again.');
    } finally {
      this.busy.set(false);
    }
  }
}
