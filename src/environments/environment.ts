// Public client configuration only. Nothing here is secret:
// - the publishable key is designed to ship in browsers (row-level security protects the data)
// Never put the service_role/secret key here. Push keys live server-side in Supabase Vault.
export const environment = {
  supabaseUrl: 'https://vmjwoohldyimuvppsgpv.supabase.co',
  supabasePublishableKey: 'sb_publishable_uSCeyaSHGksfGJZW8cCJng_cl0M40vN',
  /** Postgres schema that holds this app's tables (shared project, isolated schema). */
  dbSchema: 'mytasks',
};
