import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth';
import { ListColor } from '../../core/models';
import { PushService } from '../../core/push';
import { TasksStore } from '../../core/tasks.store';
import { THEMES, ThemeService } from '../../core/theme';

@Component({
  selector: 'app-settings',
  template: `
    <div class="page">
      <h1 class="display">Settings</h1>

      <section class="card panel">
        <h2>Account</h2>
        <p class="muted">{{ auth.user()?.email }}</p>
        <button type="button" class="btn ghost" (click)="signOut()">Sign out</button>
      </section>

      <section class="card panel">
        <h2>Reminders on this device</h2>
        @switch (push.state()) {
          @case ('on') { <p class="muted">Notifications are on.</p>
            <button type="button" class="btn ghost" (click)="push.disable()">Turn off</button> }
          @case ('off') { <p class="muted">Get a notification before tasks start.</p>
            <button type="button" class="btn primary" (click)="push.enable()">Turn on notifications</button> }
          @case ('blocked') { <p class="muted">Notifications are blocked for this site in your browser settings.</p> }
          @case ('not-configured') { <p class="muted">Reminders are still being set up on the server. Try again in a minute.</p>
            <button type="button" class="btn ghost" (click)="push.enable()">Try again</button> }
          @case ('error') { <p class="muted">This browser couldn't turn on notifications. Install the app to your home screen and try from there.</p>
            <button type="button" class="btn ghost" (click)="push.enable()">Try again</button> }
          @default { <p class="muted">Install the app (Chrome menu → Add to Home screen) and open it from there to get reminders.</p> }
        }
      </section>

      <section class="card panel">
        <h2>Theme</h2>
        @for (group of themeGroups; track group.label) {
          <h3 class="group">{{ group.label }}</h3>
          <div class="themes" role="radiogroup" [attr.aria-label]="group.label + ' themes'">
            @for (t of group.items; track t.id) {
              <button type="button" class="theme" role="radio" [attr.aria-checked]="theme.theme() === t.id" (click)="theme.theme.set(t.id)">
                <!-- the preview carries its own data-theme, so it is drawn in that theme's colours -->
                <span class="preview" [attr.data-theme]="t.id" aria-hidden="true">
                  <span class="p-hero"><span class="p-num">23</span><span class="p-time"></span></span>
                  <span class="p-row"><span class="p-dot"></span><span class="p-line"></span></span>
                  <span class="p-row"><span class="p-dot on"></span><span class="p-line short"></span></span>
                </span>
                <span class="t-label">{{ t.label }}</span>
              </button>
            }
          </div>
        }
      </section>

      <section class="card panel">
        <h2>Lists</h2>
        <ul class="lists">
          @for (l of store.lists(); track l.id) {
            <li><span class="dot" [style.background]="'var(--' + (l.color ?? 'personal') + ')'"></span>{{ l.name }}</li>
          } @empty { <li class="muted">No lists yet.</li> }
        </ul>
        <form class="add" (submit)="$event.preventDefault(); addList()">
          <label for="list" class="sr-only">New list name</label>
          <input id="list" placeholder="New list" [value]="listName()" (input)="listName.set($any($event.target).value)" />
          <div class="chips" role="group" aria-label="Colour">
            @for (c of colors; track c) {
              <button type="button" class="swatch" [attr.aria-label]="c" [attr.aria-pressed]="listColor() === c"
                [style.background]="'var(--' + c + ')'" (click)="listColor.set(c)"></button>
            }
          </div>
          <button type="submit" class="btn primary" [disabled]="!listName().trim()">Add</button>
        </form>
      </section>
    </div>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    .page { padding: 24px 16px; display: flex; flex-direction: column; gap: 12px; }
    h1 { font-size: 34px; font-weight: 500; margin-bottom: 4px; }
    .panel { border-radius: var(--radius-panel); padding: 16px; display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
    h2 { font-size: 16px; font-weight: 500; }
    .muted { margin: 0; color: var(--muted); font-size: 14px; }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; }
    .group { font-size: 12px; font-weight: 500; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); margin: 6px 0 0; }
    .themes { align-self: stretch; width: 100%; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px 10px; }
    @media (min-width: 600px) { .themes { grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); } }
    .t-label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .theme { border: none; background: none; padding: 0; display: flex; flex-direction: column; gap: 6px; align-items: stretch; text-align: left; color: var(--text); }
    .preview {
      display: flex; flex-direction: column; gap: 5px; padding: 6px; border-radius: 16px; background: var(--bg);
      border: 1px solid var(--border); outline: 2px solid transparent; outline-offset: 2px; transition: outline-color 0.15s;
    }
    .theme[aria-checked='true'] .preview { outline-color: var(--accent); }
    .theme:focus-visible { outline: none; }
    .theme:focus-visible .preview { outline-color: var(--muted); }
    .p-hero { height: 38px; border-radius: 10px; background: var(--hero); display: flex; align-items: flex-end; justify-content: space-between; padding: 4px 7px; }
    .p-num { font-family: var(--font-display); font-weight: 300; font-size: 20px; line-height: 1; color: var(--hero-text); }
    .p-time { width: 16px; height: 6px; border-radius: 3px; background: var(--hero-time); margin-bottom: 3px; }
    .p-row { display: flex; align-items: center; gap: 5px; padding: 3px 4px; border-radius: 7px; background: var(--surface); }
    .p-dot { width: 8px; height: 8px; border-radius: 50%; border: 1.5px solid var(--muted); flex-shrink: 0; }
    .p-dot.on { background: var(--accent); border-color: var(--accent); }
    .p-line { height: 4px; flex: 1; border-radius: 2px; background: var(--time); opacity: 0.8; }
    .p-line.short { flex: 0 0 55%; background: var(--muted); opacity: 0.5; }
    .t-label { font-size: 13px; font-weight: 500; padding-left: 2px; }
    .theme[aria-checked='true'] .t-label { color: var(--accent); }
    .lists { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
    .lists li { display: flex; align-items: center; gap: 10px; }
    .dot { width: 10px; height: 10px; border-radius: 5px; }
    .add { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
    .add input { min-height: var(--tap); padding: 0 14px; border-radius: 22px; border: 1px solid var(--border); background: var(--bg); }
    .swatch { width: 32px; height: 32px; border-radius: 16px; border: 3px solid transparent; }
    .swatch[aria-pressed='true'] { border-color: var(--text); }
  `,
})
export class Settings {
  protected readonly auth = inject(AuthService);
  protected readonly push = inject(PushService);
  protected readonly theme = inject(ThemeService);
  protected readonly store = inject(TasksStore);
  private readonly router = inject(Router);

  protected readonly themeGroups = [
    { label: 'Light', items: THEMES.filter((t) => !t.dark) },
    { label: 'Dark', items: THEMES.filter((t) => t.dark) },
  ];
  protected readonly colors: ListColor[] = ['work', 'home', 'health', 'personal'];
  protected readonly listName = signal('');
  protected readonly listColor = signal<ListColor>('work');

  protected async addList(): Promise<void> {
    const name = this.listName().trim();
    if (!name) return;
    this.listName.set('');
    await this.store.addList(name, this.listColor());
  }

  protected async signOut(): Promise<void> {
    await this.auth.signOut();
    void this.router.navigate(['/login']);
  }
}
