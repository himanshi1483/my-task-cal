/**
 * End-to-end encryption for locked notes (browser WebCrypto, no dependencies).
 *
 *  passphrase ──PBKDF2-SHA256 (600k iterations, 16-byte random salt)──▶ AES-256-GCM key (non-extractable, memory only)
 *  note       ──AES-256-GCM (fresh 96-bit IV per save, AAD = "<user_id>:<note_id>")──▶ base64 ciphertext
 *
 * The server stores only salt, iteration count, a verifier (a known string encrypted with the key, used to
 * check a passphrase), and per-note ciphertext + IV. Without the passphrase the data cannot be read —
 * by the server, by Supabase, or by us. Binding the AAD to user and note id stops a ciphertext from being
 * copied onto another note or another account.
 */

export const KDF_ITERATIONS = 600_000; // OWASP 2023 guidance for PBKDF2-HMAC-SHA256
const VERIFIER_TEXT = 'mytasks-notes-verifier-v1';
const enc = new TextEncoder();
const dec = new TextDecoder();

export type NoteKind = 'text' | 'checklist' | 'passwords';

export interface CheckItem {
  id: string;
  text: string;
  done: boolean;
}

export interface LoginItem {
  id: string;
  site: string;
  username: string;
  password: string;
}

export type NoteItem = CheckItem | LoginItem;

export interface NoteContent {
  title: string;
  body: string;
  /** Checklist items or password rows; for locked notes these are encrypted together with title/body. */
  items?: NoteItem[];
}

export function toB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

export function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function randomBytes(n: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(n));
}

/** Derive the AES key from a passphrase. Normalised so the same phrase typed on another device matches. */
export async function deriveKey(passphrase: string, saltB64: string, iterations = KDF_ITERATIONS): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', enc.encode(passphrase.normalize('NFKC')), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(saltB64), iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false, // non-extractable: the raw key can't be read out of the browser
    ['encrypt', 'decrypt'],
  );
}

async function encryptBytes(key: CryptoKey, data: Uint8Array<ArrayBuffer>, aad: string): Promise<{ payload: string; iv: string }> {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, key, data);
  return { payload: toB64(new Uint8Array(ct)), iv: toB64(iv) };
}

async function decryptBytes(key: CryptoKey, payload: string, iv: string, aad: string): Promise<Uint8Array> {
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64(iv), additionalData: enc.encode(aad) },
    key,
    fromB64(payload),
  );
  return new Uint8Array(pt);
}

export function noteAad(userId: string, noteId: string): string {
  return `${userId}:${noteId}`;
}

export function encryptNote(key: CryptoKey, content: NoteContent, aad: string): Promise<{ payload: string; iv: string }> {
  return encryptBytes(key, enc.encode(JSON.stringify({ title: content.title, body: content.body, items: content.items ?? [] })), aad);
}

/** Throws if the passphrase is wrong or the ciphertext was tampered with / moved to another note. */
export async function decryptNote(key: CryptoKey, payload: string, iv: string, aad: string): Promise<NoteContent> {
  const parsed = JSON.parse(dec.decode(await decryptBytes(key, payload, iv, aad))) as Partial<NoteContent>;
  return { title: parsed.title ?? '', body: parsed.body ?? '', items: Array.isArray(parsed.items) ? parsed.items : [] };
}

export function makeVerifier(key: CryptoKey, userId: string): Promise<{ payload: string; iv: string }> {
  return encryptBytes(key, enc.encode(VERIFIER_TEXT), `verifier:${userId}`);
}

export async function checkVerifier(key: CryptoKey, userId: string, payload: string, iv: string): Promise<boolean> {
  try {
    return dec.decode(await decryptBytes(key, payload, iv, `verifier:${userId}`)) === VERIFIER_TEXT;
  } catch {
    return false;
  }
}
