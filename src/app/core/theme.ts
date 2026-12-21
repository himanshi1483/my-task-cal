import { effect, Injectable, signal } from '@angular/core';

export type ThemeName = 'ink' | 'midnight' | 'sage' | 'plum';
export const THEMES: { id: ThemeName; label: string }[] = [
  { id: 'ink', label: 'Ink' },
  { id: 'midnight', label: 'Midnight' },
  { id: 'sage', label: 'Sage & Terracotta' },
  { id: 'plum', label: 'Plum & Peach' },
];

const KEY = 'mytasks.theme';

/** Theme is a per-device preference (stored locally); colours live in styles.scss as CSS variables. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly theme = signal<ThemeName>(this.read());

  constructor() {
    effect(() => {
      const t = this.theme();
      document.documentElement.dataset['theme'] = t;
      try {
        localStorage.setItem(KEY, t);
      } catch {
        /* storage unavailable: keep in memory */
      }
      const meta = document.querySelector('meta[name="theme-color"]');
      meta?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
    });
  }

  private read(): ThemeName {
    try {
      const v = localStorage.getItem(KEY) as ThemeName | null;
      if (v && THEMES.some((t) => t.id === v)) return v;
    } catch {
      /* ignore */
    }
    return 'ink';
  }
}
