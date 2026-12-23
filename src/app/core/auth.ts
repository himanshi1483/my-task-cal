import { computed, inject, Injectable, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import type { Session } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';
import { SupabaseService } from './supabase';

@Injectable({ providedIn: 'root' })
export class AuthService {
  /** Why a Google sign-in came back without a session. Read first, before Supabase or the router clean the URL. */
  readonly oauthError = signal(readOAuthError());
  private readonly sb = inject(SupabaseService).client;

  readonly session = signal<Session | null>(null);
  /** true once the stored session (if any) has been read */
  readonly ready = signal(false);
  readonly user = computed(() => this.session()?.user ?? null);
  readonly displayName = computed(() => {
    const meta = this.user()?.user_metadata as { full_name?: string; name?: string } | undefined;
    return (meta?.full_name ?? meta?.name ?? '').split(' ')[0] || null;
  });

  private readonly readyPromise: Promise<void>;

  constructor() {
    this.readyPromise = this.sb.auth.getSession().then(({ data }) => {
      this.session.set(data.session);
      this.ready.set(true);
    });
    this.sb.auth.onAuthStateChange((event, session) => {
      this.session.set(session);
      // User arrived from a "reset password" email: send them to set a new one
      if (event === 'PASSWORD_RECOVERY') this.recovering.set(true);
    });
  }

  /** true after opening a password-reset link, until a new password is saved */
  readonly recovering = signal(false);

  whenReady(): Promise<void> {
    return this.readyPromise;
  }

  /** Friendly message for the error, or null on success. */
  async signIn(email: string, password: string): Promise<string | null> {
    const { error } = await this.sb.auth.signInWithPassword({ email: email.trim(), password });
    return error ? friendly(error.message) : null;
  }

  /** Is Google switched on in Supabase? Asked at run time so the button never leads to a raw error page. */
  async googleEnabled(): Promise<boolean> {
    try {
      const res = await fetch(`${environment.supabaseUrl}/auth/v1/settings`, {
        headers: { apikey: environment.supabasePublishableKey },
      });
      return res.ok && (await res.json())?.external?.google === true;
    } catch {
      return false;
    }
  }

  /** Leaves the app for Google's account picker; on success the browser returns to /login already signed in. */
  async signInWithGoogle(): Promise<string | null> {
    const { error } = await this.sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${location.origin}/login`, queryParams: { prompt: 'select_account' } },
    });
    return error ? friendly(error.message) : null;
  }

  /** Returns 'signed-in', 'confirm-email' (Supabase sent a confirmation link) or an error message. */
  async signUp(email: string, password: string): Promise<'signed-in' | 'confirm-email' | string> {
    const { data, error } = await this.sb.auth.signUp({
      email: email.trim(),
      password,
      options: { emailRedirectTo: `${location.origin}/today` },
    });
    if (error) return friendly(error.message);
    // Existing email: Supabase sends no email and returns a user with no identities (anti-enumeration)
    if (!data.session && data.user && (data.user.identities?.length ?? 0) === 0) {
      return 'That email already has an account. Sign in with its password, or use "Forgot password?".';
    }
    return data.session ? 'signed-in' : 'confirm-email';
  }

  async sendPasswordReset(email: string): Promise<string | null> {
    const { error } = await this.sb.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${location.origin}/reset-password`,
    });
    return error ? friendly(error.message) : null;
  }

  async updatePassword(password: string): Promise<string | null> {
    const { error } = await this.sb.auth.updateUser({ password });
    if (!error) this.recovering.set(false);
    return error ? friendly(error.message) : null;
  }

  async signOut(): Promise<void> {
    await this.sb.auth.signOut();
  }
}

// inject() must run before any await (Angular only allows it synchronously in the guard)
export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.whenReady();
  return auth.user() ? true : router.createUrlTree(['/login']);
};

export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.whenReady();
  return auth.user() ? router.createUrlTree(['/today']) : true;
};

/** Supabase reports a failed OAuth sign-in as ?error=… or #error=… on the return URL. */
function readOAuthError(): string | null {
  const params = [new URLSearchParams(location.search), new URLSearchParams(location.hash.slice(1))].find((p) => p.has('error'));
  // expired email links also use #error=…, but always with an otp_* code
  if (!params || params.get('error_code')?.startsWith('otp_')) return null;
  if (params.get('error') === 'access_denied') return 'Google sign-in was cancelled, or this account is not on the allowed list.';
  return 'Google sign-in did not work. Please try again.';
}

/** Map Supabase auth errors to plain language. */
function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return 'Email or password is wrong.';
  if (m.includes('email not confirmed')) return 'Confirm your email first — check your inbox for the link.';
  if (m.includes('already registered') || m.includes('already been registered')) return 'That email already has an account. Sign in instead.';
  if (m.includes('password should be') || m.includes('weak password')) return 'Use a longer password (at least 8 characters).';
  if (m.includes('rate limit') || m.includes('too many')) return 'Too many attempts. Wait a minute and try again.';
  if (m.includes('failed to fetch') || m.includes('network') || m.includes('timeout') || m.includes('gateway')) return 'Could not reach the server. Check your connection and try again.';
  if (m.includes('provider is not enabled')) return 'Email sign-in is turned off in Supabase (Authentication → Providers → Email).';
  return message;
}
