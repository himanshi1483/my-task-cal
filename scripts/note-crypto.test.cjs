const c = require('./.note-crypto.cjs');
const assert = (cond, msg) => { if (!cond) { console.log('FAIL', msg); process.exitCode = 1; } else console.log('ok  ', msg); };
(async () => {
  const user = '00000000-0000-0000-0000-000000000001', other = '00000000-0000-0000-0000-000000000002';
  const salt = c.toB64(c.randomBytes(16));
  let t = Date.now();
  const key = await c.deriveKey('correct horse battery staple', salt);
  console.log(`     key derivation took ${Date.now() - t} ms (600k PBKDF2 iterations)`);
  const v = await c.makeVerifier(key, user);
  assert(await c.checkVerifier(key, user, v.payload, v.iv), 'right passphrase passes the verifier');
  const wrong = await c.deriveKey('correct horse battery stapler', salt);
  assert(!(await c.checkVerifier(wrong, user, v.payload, v.iv)), 'wrong passphrase fails the verifier');
  assert(!(await c.checkVerifier(key, other, v.payload, v.iv)), 'verifier is bound to the user');
  // NFKC normalisation: full-width digits typed on another keyboard derive the same key
  const k2 = await c.deriveKey('ｐａｓｓ１２３', salt), k3 = await c.deriveKey('pass123', salt);
  const vv = await c.makeVerifier(k2, user);
  assert(await c.checkVerifier(k3, user, vv.payload, vv.iv), 'passphrase is unicode-normalised');

  const aad = c.noteAad(user, 'note-1');
  const secret = { title: 'Bank', body: 'Account 12-3456-7890123-00 · recovery code ABCD-EFGH' };
  const e1 = await c.encryptNote(key, secret, aad);
  const e2 = await c.encryptNote(key, secret, aad);
  assert(!e1.payload.includes('Bank') && !Buffer.from(e1.payload, 'base64').toString('latin1').includes('Bank'), 'ciphertext contains no plaintext');
  assert(e1.iv !== e2.iv && e1.payload !== e2.payload, 'same note encrypts differently each save (fresh IV)');
  const d = await c.decryptNote(key, e1.payload, e1.iv, aad);
  assert(d.title === secret.title && d.body === secret.body, 'round-trip decrypts exactly');
  const fails = async (fn) => { try { await fn(); return false; } catch { return true; } };
  assert(await fails(() => c.decryptNote(wrong, e1.payload, e1.iv, aad)), 'wrong key cannot decrypt');
  assert(await fails(() => c.decryptNote(key, e1.payload, e1.iv, c.noteAad(user, 'note-2'))), 'ciphertext moved to another note is rejected');
  assert(await fails(() => c.decryptNote(key, e1.payload, e1.iv, c.noteAad(other, 'note-1'))), 'ciphertext moved to another account is rejected');
  const bytes = Buffer.from(e1.payload, 'base64'); bytes[5] ^= 1;
  assert(await fails(() => c.decryptNote(key, bytes.toString('base64'), e1.iv, aad)), 'tampered ciphertext is rejected');
  const big = { title: 'Long', body: 'x'.repeat(50000) + ' 日本語 ✓' };
  const eb = await c.encryptNote(key, big, aad);
  assert((await c.decryptNote(key, eb.payload, eb.iv, aad)).body === big.body, 'long + unicode note round-trips');
})();
