import { computed, inject, Injectable, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import type { Session } from '@supabase/supabase-js';
import { SupabaseService } from './supabase';

@Injectable({ providedIn: 'root' })
export class AuthService {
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
    this.sb.auth.onAuthStateChange((_event, session) => this.session.set(session));
  }

  whenReady(): Promise<void> {
    return this.readyPromise;
  }

  signInWithGoogle(): Promise<unknown> {
    return this.sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${location.origin}/today` },
    });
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
