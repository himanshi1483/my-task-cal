import { Component, inject, signal } from '@angular/core';
import { AuthService } from '../../core/auth';

@Component({
  selector: 'app-login',
  template: `
    <div class="wrap">
      <section class="hero panel">
        <span class="eyebrow">Your days, your way</span>
        <h1 class="big-number">MyTasks</h1>
        <p>Tasks, ideas and your own calendar — synced between phone and desktop.</p>
        <button type="button" class="btn hero-btn" (click)="signIn()" [disabled]="busy()">
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="currentColor" d="M21.35 11.1H12v2.98h5.35c-.23 1.4-1.66 4.1-5.35 4.1a5.94 5.94 0 0 1 0-11.88c1.84 0 3.07.78 3.77 1.45l2.57-2.48C16.7 3.75 14.56 2.8 12 2.8a9.2 9.2 0 1 0 0 18.4c5.31 0 8.83-3.73 8.83-8.99 0-.6-.07-1.06-.15-1.51z"/>
          </svg>
          {{ busy() ? 'Opening Google…' : 'Continue with Google' }}
        </button>
        @if (error()) { <p role="alert" class="err">{{ error() }}</p> }
      </section>
    </div>
  `,
  styles: `
    .wrap { min-height: 100dvh; display: grid; place-items: center; padding: 20px; }
    .panel { width: min(420px, 100%); padding: 32px 24px; display: flex; flex-direction: column; gap: 16px; }
    h1 { font-size: 64px; }
    p { margin: 0; font-size: 16px; line-height: 1.5; opacity: 0.85; }
    .btn { align-self: flex-start; margin-top: 8px; }
    .err { color: var(--hero-time); font-size: 14px; }
  `,
})
export class Login {
  private readonly auth = inject(AuthService);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async signIn(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.auth.signInWithGoogle();
    } catch (e) {
      this.error.set('Could not reach Google sign-in. Try again.');
      this.busy.set(false);
    }
  }
}
