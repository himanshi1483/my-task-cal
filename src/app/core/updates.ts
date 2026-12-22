import { ApplicationRef, inject, Injectable } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { filter, first } from 'rxjs';

/**
 * Keeps the installed PWA on the latest deploy.
 * The service worker downloads new versions in the background; when one is ready we reload,
 * so a deploy shows up on the next open instead of needing a cache clear.
 */
@Injectable({ providedIn: 'root' })
export class UpdateService {
  private readonly sw = inject(SwUpdate);
  private readonly appRef = inject(ApplicationRef);
  private readonly router = inject(Router);

  start(): void {
    if (!this.sw.isEnabled) return;

    // New version downloaded → switch to it right away
    this.sw.versionUpdates
      .pipe(filter((e): e is VersionReadyEvent => e.type === 'VERSION_READY'))
      .subscribe(() => this.applyWhenSafe());

    // Broken cache (e.g. files removed by a deploy) → recover with a fresh load
    this.sw.unrecoverable.subscribe(() => location.reload());

    // Check on start-up (once the app is stable), whenever the app comes back to the foreground, and hourly
    this.appRef.isStable.pipe(first((s) => s)).subscribe(() => void this.check());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void this.check();
    });
    setInterval(() => void this.check(), 60 * 60 * 1000);
  }

  /** Reload now, unless the user is mid-edit in the task editor — then wait until they leave it. */
  private applyWhenSafe(): void {
    const editing = () => this.router.url.startsWith('/task/');
    const apply = () => void this.sw.activateUpdate().then(() => location.reload());
    if (!editing()) return apply();
    this.router.events
      .pipe(first((e) => e instanceof NavigationEnd && !editing()))
      .subscribe(apply);
  }

  private async check(): Promise<void> {
    try {
      await this.sw.checkForUpdate();
    } catch {
      /* offline: try again later */
    }
  }
}
