import { Component } from '@angular/core';

/**
 * Next milestone (see build plan): swipeable day cards + Month (Grid heat map / List agenda),
 * as designed on the canvas. Data comes from TasksStore.instancesOn(day).
 */
@Component({
  selector: 'app-calendar',
  template: `
    <div class="page">
      <section class="card panel">
        <h1 class="display">Calendar</h1>
        <p>Day cards and the Month grid/list view come next. Your tasks already show on Today.</p>
      </section>
    </div>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    .page { padding: 24px 16px; }
    .panel { padding: 22px; }
    h1 { font-size: 34px; }
    p { color: var(--muted); }
  `,
})
export class Calendar {}
