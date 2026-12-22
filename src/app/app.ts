import { Component, effect, inject } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth';
import { ThemeService } from './core/theme';
import { UpdateService } from './core/updates';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: '<router-outlet />',
})
export class App {
  // Instantiate early so the saved theme is applied before first paint of routed views
  private readonly theme = inject(ThemeService);

  constructor() {
    inject(UpdateService).start();
    const auth = inject(AuthService);
    const router = inject(Router);
    // Opening a password-reset email link always lands on the "set new password" page
    effect(() => {
      if (auth.recovering() && !router.url.startsWith('/reset-password')) void router.navigate(['/reset-password']);
    });
  }
}
