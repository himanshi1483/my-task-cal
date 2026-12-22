import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

/** Signed-in layout: bottom tab bar on phones, side rail on wide screens. */
@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="shell">
      <nav aria-label="Main" class="nav">
        <span class="brand display" aria-hidden="true"><img src="logo.svg" alt="" width="28" height="28" />MyTasks</span>
        @for (item of items; track item.path) {
          <a [routerLink]="item.path" routerLinkActive="active" ariaCurrentWhenActive="page">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
              stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path [attr.d]="item.icon" /></svg>
            <span>{{ item.label }}</span>
          </a>
        }
      </nav>
      <main class="content"><router-outlet /></main>
    </div>
  `,
  styles: `
    .shell { min-height: 100dvh; display: flex; flex-direction: column-reverse; }
    .content { flex: 1; min-width: 0; padding-bottom: 8px; }
    .nav {
      position: sticky; bottom: 0; z-index: 10;
      display: grid; grid-template-columns: repeat(5, minmax(0, 1fr));
      background: var(--surface); border-top: 1px solid var(--border);
      padding: 6px 8px calc(10px + env(safe-area-inset-bottom));
    }
    .brand { display: none; }
    .nav a {
      display: flex; flex-direction: column; align-items: center; gap: 4px; min-height: var(--tap);
      padding: 6px 0; text-decoration: none; color: var(--muted); font-size: 12px; font-weight: 400;
    }
    .nav a.active { color: var(--accent); font-weight: 400; }

    @media (min-width: 900px) {
      .shell { flex-direction: row; }
      .nav {
        position: sticky; top: 0; height: 100dvh; width: 220px; flex-shrink: 0;
        display: flex; flex-direction: column; gap: 2px; padding: 24px 16px;
        border-top: none; border-right: 1px solid var(--border);
      }
      .brand { display: flex; align-items: center; gap: 10px; font-size: 20px; font-weight: 400; padding: 0 12px 20px; }
      .brand img { border-radius: 8px; }
      .nav a { flex-direction: row; gap: 10px; padding: 0 12px; border-radius: 10px; font-size: 14px; }
      .nav a.active { background: var(--hero); color: var(--hero-text); }
    }
  `,
})
export class Shell {
  protected readonly items = [
    { path: '/today', label: 'Today', icon: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4' },
    { path: '/calendar', label: 'Calendar', icon: 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM16 2v4M8 2v4M3 10h18' },
    { path: '/ideas', label: 'Ideas', icon: 'M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V16h8v-1.3A7 7 0 0 0 12 2z' },
    { path: '/notes', label: 'Notes', icon: 'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h5' },
    { path: '/settings', label: 'Settings', icon: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z' },
  ];
}
