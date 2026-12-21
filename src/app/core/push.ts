import { inject, Injectable, signal } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import { environment } from '../../environments/environment';
import { AuthService } from './auth';
import { SupabaseService } from './supabase';

export type PushState = 'unsupported' | 'not-configured' | 'off' | 'on' | 'blocked';

/** Registers this device for reminder notifications (Web Push via the Angular service worker). */
@Injectable({ providedIn: 'root' })
export class PushService {
  private readonly swPush = inject(SwPush);
  private readonly sb = inject(SupabaseService).client;
  private readonly auth = inject(AuthService);

  readonly state = signal<PushState>('off');

  constructor() {
    this.refresh();
    this.swPush.subscription.subscribe(() => this.refresh());
  }

  private refresh(): void {
    if (!this.swPush.isEnabled) return this.state.set('unsupported');
    if (!environment.vapidPublicKey) return this.state.set('not-configured');
    if (typeof Notification !== 'undefined' && Notification.permission === 'denied') return this.state.set('blocked');
    this.swPush.subscription.subscribe((s) => this.state.set(s ? 'on' : 'off'));
  }

  async enable(): Promise<void> {
    const user = this.auth.user();
    if (!user || !this.swPush.isEnabled || !environment.vapidPublicKey) return;
    const sub = await this.swPush.requestSubscription({ serverPublicKey: environment.vapidPublicKey });
    const json = sub.toJSON();
    const { error } = await this.sb.from('push_subscriptions').upsert(
      {
        user_id: user.id,
        endpoint: json.endpoint,
        p256dh: json.keys?.['p256dh'],
        auth: json.keys?.['auth'],
        device_label: navigator.userAgent.slice(0, 120),
      },
      { onConflict: 'endpoint' },
    );
    if (error) console.error('[Push] save failed', error.message);
    this.state.set(error ? 'off' : 'on');
  }

  async disable(): Promise<void> {
    const sub = await new Promise<PushSubscription | null>((r) => this.swPush.subscription.subscribe(r));
    if (sub) await this.sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
    await this.swPush.unsubscribe().catch(() => undefined);
    this.state.set('off');
  }
}
