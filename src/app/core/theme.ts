import { effect, Injectable, signal } from '@angular/core';

export type ThemeName =
  | 'ink' | 'sage' | 'plum' | 'apricot' | 'rose' | 'ocean'
  | 'midnight' | 'espresso' | 'forest' | 'plum-night';

export const THEMES: { id: ThemeName; label: string; dark: boolean }[] = [
  { id: 'ink', label: 'Ink', dark: false },
  { id: 'apricot', label: 'Apricot', dark: false },
  { id: 'rose', label: 'Rose', dark: false },
  { id: 'plum', label: 'Plum & Peach', dark: false },
  { id: 'sage', label: 'Sage', dark: false },
  { id: 'ocean', label: 'Ocean', dark: false },
  { id: 'midnight', label: 'Midnight', dark: true },
  { id: 'plum-night', label: 'Plum Night', dark: true },
  { id: 'espresso', label: 'Espresso', dark: true },
  { id: 'forest', label: 'Forest', dark: true },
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
