import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth';
import { Shell } from './shell/shell';

export const routes: Routes = [
  { path: 'login', canActivate: [guestGuard], loadComponent: () => import('./features/login/login').then((m) => m.Login) },
  { path: 'reset-password', loadComponent: () => import('./features/login/reset-password').then((m) => m.ResetPassword) },
  {
    path: '',
    component: Shell,
    canActivate: [authGuard],
    children: [
      { path: 'today', loadComponent: () => import('./features/today/today').then((m) => m.Today) },
      { path: 'calendar', loadComponent: () => import('./features/calendar/calendar').then((m) => m.Calendar) },
      { path: 'ideas', loadComponent: () => import('./features/ideas/ideas').then((m) => m.Ideas) },
      { path: 'notes', loadComponent: () => import('./features/notes/notes').then((m) => m.Notes) },
      { path: 'notes/:id', loadComponent: () => import('./features/notes/note-editor').then((m) => m.NoteEditor) },
      { path: 'settings', loadComponent: () => import('./features/settings/settings').then((m) => m.Settings) },
      { path: 'task/:id', loadComponent: () => import('./features/editor/editor').then((m) => m.Editor) },
      { path: '', pathMatch: 'full', redirectTo: 'today' },
    ],
  },
  { path: '**', redirectTo: 'today' },
];
