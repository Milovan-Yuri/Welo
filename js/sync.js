(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./projection'));
  else root.Sync = factory(root.Projection);
})(typeof self !== 'undefined' ? self : this, function (Projection) {
  'use strict';

  const VAULT_FILE = 'vault.json';
  const NOTIFY_TYPES = new Set(['rule.set', 'settings.set', 'holiday.set', 'holiday.del', 'import.run']);

  // Sauvegarde mémoire : pour les tests
  class MemoryBackend {
    constructor() { this.files = new Map(); }
    async list() { return Array.from(this.files.keys()).map(name => ({ name })); }
    async read(name) { if (!this.files.has(name)) throw new Error('introuvable : ' + name); return this.files.get(name); }
    async write(name, text) { this.files.set(name, text); }
  }

  // Dossier Google Drive, un fichier JSON chiffré par lot d'événements et par appareil.
  // Portée OAuth « drive.file » : l'application ne voit que les fichiers qu'elle a créés.
  class DriveBackend {
    constructor(getToken, folderName) {
      this.getToken = getToken;
      this.folderName = folderName || 'Conges-RH-Journal';
      this.folderId = null;
      this.ids = new Map();
    }

    async _fetch(url, opts) {
      const token = await this.getToken();
      const r = await fetch(url, Object.assign({}, opts, { headers: Object.assign({ Authorization: 'Bearer ' + token }, opts && opts.headers) }));
      if (!r.ok) throw new Error('Drive ' + r.status + ' : ' + (await r.text()).slice(0, 200));
      return r;
    }

    async _init() {
      if (this.folderId) return;
      const q = encodeURIComponent("name='" + this.folderName + "' and mimeType='application/vnd.google-apps.folder' and trashed=false");
      const found = await (await this._fetch('https://www.googleapis.com/drive/v3/files?q=' + q + '&fields=files(id)')).json();
      if (found.files && found.files.length) { this.folderId = found.files[0].id; return; }
      const made = await (await this._fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: this.folderName, mimeType: 'application/vnd.google-apps.folder' })
      })).json();
      this.folderId = made.id;
    }

    async list() {
      await this._init();
      const out = [];
      let page = '';
      do {
        const q = encodeURIComponent("'" + this.folderId + "' in parents and trashed=false");
        const j = await (await this._fetch('https://www.googleapis.com/drive/v3/files?q=' + q + '&pageSize=1000&fields=nextPageToken,files(id,name)' + (page ? '&pageToken=' + page : ''))).json();
        for (const f of j.files || []) { this.ids.set(f.name, f.id); out.push({ name: f.name }); }
        page = j.nextPageToken || '';
      } while (page);
      return out;
    }

    async read(name) {
      if (!this.ids.has(name)) await this.list();
      return (await this._fetch('https://www.googleapis.com/drive/v3/files/' + this.ids.get(name) + '?alt=media')).text();
    }

    async write(name, text) {
      await this._init();
      const boundary = 'b' + Math.random().toString(36).slice(2);
      const meta = JSON.stringify({ name, parents: [this.folderId], mimeType: 'application/json' });
      const body = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta +
        '\r\n--' + boundary + '\r\nContent-Type: application/json\r\n\r\n' + text + '\r\n--' + boundary + '--';
      const j = await (await this._fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
        method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body
      })).json();
      this.ids.set(name, j.id);
    }
  }

  // Première utilisation : crée la phrase secrète (sel + témoin) ; sinon la vérifie.
  // Renvoie le vault déverrouillé.
  async function openVault(backend, VaultClass, passphrase) {
    const files = await backend.list();
    if (files.some(f => f.name === VAULT_FILE)) {
      return VaultClass.unlock(passphrase, JSON.parse(await backend.read(VAULT_FILE)));
    }
    const { vault, descriptor } = await VaultClass.create(passphrase);
    await backend.write(VAULT_FILE, JSON.stringify(descriptor));
    return vault;
  }

  // Synchronisation : récupère les lots des autres appareils, puis dépose les événements locaux.
  // Le journal est en ajout seul : fusionner = réunir les événements (sans doublons).
  async function sync(store, backend, vault) {
    const files = await backend.list();
    const seen = new Set(store.meta.seenFiles);
    const pulledEvents = [];
    for (const f of files) {
      if (f.name === VAULT_FILE || seen.has(f.name)) continue;
      const events = JSON.parse(await vault.decrypt(await backend.read(f.name)));
      pulledEvents.push(...store.merge(events));
      seen.add(f.name);
    }
    for (const e of pulledEvents) {
      if (NOTIFY_TYPES.has(e.type) && !(e.type === 'import.run' && !(e.data && e.data.summary))) {
        store.addNotification('Modification reçue' + (e.author ? ' de ' + e.author : '') + ' : ' + Projection.label(e, store.state()));
      }
    }
    const local = store.unpushed();
    let pushed = 0;
    if (local.length) {
      const name = 'ev-' + store.deviceId + '-' + Date.now().toString(36) + '.json';
      await backend.write(name, await vault.encrypt(JSON.stringify(local)));
      store.markPushed(local.map(e => e.id));
      seen.add(name);
      pushed = local.length;
    }
    store.meta.seenFiles = Array.from(seen);
    store.meta.lastSync = store.clock();
    await store.saveMeta();
    return { pulled: pulledEvents.length, pushed };
  }

  // Authentification Google (Google Identity Services, flux « token » côté navigateur)
  function createGoogleAuth(clientId, scopes) {
    let token = null;
    let expires = 0;
    let client = null;
    function load() {
      return new Promise((resolve, reject) => {
        if (window.google && window.google.accounts) return resolve();
        const s = document.createElement('script');
        s.src = 'https://accounts.google.com/gsi/client';
        s.onload = resolve;
        s.onerror = () => reject(new Error('Impossible de charger Google Identity Services (hors ligne ?)'));
        document.head.appendChild(s);
      });
    }
    async function getToken(interactive) {
      if (token && Date.now() < expires - 60000) return token;
      await load();
      return new Promise((resolve, reject) => {
        client = client || google.accounts.oauth2.initTokenClient({
          client_id: clientId, scope: scopes.join(' '),
          callback: r => {
            if (r.error) return reject(new Error(r.error_description || r.error));
            token = r.access_token;
            expires = Date.now() + (r.expires_in || 3600) * 1000;
            resolve(token);
          },
          error_callback: e => reject(new Error(e.message || e.type || 'Connexion Google annulée'))
        });
        client.requestAccessToken({ prompt: interactive ? 'consent' : '' });
      });
    }
    return { getToken, isConnected: () => !!token && Date.now() < expires };
  }

  return { VAULT_FILE, MemoryBackend, DriveBackend, openVault, sync, createGoogleAuth };
});
