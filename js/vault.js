(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('crypto').webcrypto);
  else root.Vault = factory(root.crypto);
})(typeof self !== 'undefined' ? self : this, function (webcrypto) {
  'use strict';

  // Chiffrement des fichiers du journal avant dépôt sur Drive : AES-GCM 256, clé dérivée
  // de votre phrase secrète par PBKDF2 (310 000 itérations). Drive ne voit que du chiffré.
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const b64 = buf => { let s = ''; new Uint8Array(buf).forEach(c => { s += String.fromCharCode(c); }); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

  async function deriveKey(passphrase, salt) {
    const base = await webcrypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    return webcrypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  class Vault {
    constructor(key) { this.key = key; }

    // Création : renvoie le vault et la description à déposer en clair sur Drive (sel + témoin)
    static async create(passphrase) {
      const salt = webcrypto.getRandomValues(new Uint8Array(16));
      const v = new Vault(await deriveKey(passphrase, salt));
      return { vault: v, descriptor: { v: 1, salt: b64(salt), check: await v.encrypt('ok') } };
    }

    // Déverrouillage : lève une erreur si la phrase est fausse
    static async unlock(passphrase, descriptor) {
      const v = new Vault(await deriveKey(passphrase, unb64(descriptor.salt)));
      let ok = false;
      try { ok = (await v.decrypt(descriptor.check)) === 'ok'; } catch (e) { ok = false; }
      if (!ok) throw new Error('Phrase secrète incorrecte');
      return v;
    }

    async encrypt(text) {
      const iv = webcrypto.getRandomValues(new Uint8Array(12));
      const ct = await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, enc.encode(text));
      return JSON.stringify({ v: 1, iv: b64(iv), data: b64(ct) });
    }

    async decrypt(payload) {
      const o = JSON.parse(payload);
      const pt = await webcrypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.iv) }, this.key, unb64(o.data));
      return dec.decode(pt);
    }
  }

  return { Vault };
});
