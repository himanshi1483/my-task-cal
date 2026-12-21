// Public client configuration only. Nothing here is secret:
// - the publishable key is designed to ship in browsers (row-level security protects the data)
// - the VAPID *public* key is meant to be shared with browsers
// Never put the service_role/secret key or the VAPID private key in this file.
export const environment = {
  supabaseUrl: 'https://vmjwoohldyimuvppsgpv.supabase.co',
  supabasePublishableKey: 'sb_publishable_uSCeyaSHGksfGJZW8cCJng_cl0M40vN',
  /** Postgres schema that holds this app's tables (shared project, isolated schema). */
  dbSchema: 'mytasks',
  /** Paste the VAPID public key here after running `npx web-push generate-vapid-keys`. */
  vapidPublicKey: '',
};
