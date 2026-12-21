import { Injectable } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';

/** Single Supabase client for the app, pointed at the `mytasks` schema. */
@Injectable({ providedIn: 'root' })
export class SupabaseService {
  readonly client: SupabaseClient<any, string, any> = createClient(environment.supabaseUrl, environment.supabasePublishableKey, {
    db: { schema: environment.dbSchema },
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
}
