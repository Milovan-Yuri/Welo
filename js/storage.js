(function (root) {
  'use strict';

  // Stockage local du navigateur (IndexedDB). C'est la « base locale » de cet appareil :
  // elle fonctionne hors ligne et se synchronise avec le journal sur Drive.
  class IdbPersistence {
    constructor(name) { this.name = name || 'rh-conges'; this.db = null; }

    _open() {
      if (this.db) return Promise.resolve(this.db);
      return new Promise((resolve, reject) => {
        const req = indexedDB.open(this.name, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          db.createObjectStore('events', { keyPath: 'id' });
          db.createObjectStore('meta');
        };
        req.onsuccess = () => { this.db = req.result; resolve(this.db); };
        req.onerror = () => reject(req.error);
      });
    }

    _tx(store, mode, fn) {
      return this._open().then(db => new Promise((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const out = fn(tx.objectStore(store));
        tx.oncomplete = () => resolve(out && out.result !== undefined ? out.result : undefined);
        tx.onerror = () => reject(tx.error);
      }));
    }

    async load() {
      const events = await this._tx('events', 'readonly', s => s.getAll());
      const meta = await this._tx('meta', 'readonly', s => s.get('meta'));
      return { events: events || [], meta: meta || {} };
    }

    saveEvents(list) { return this._tx('events', 'readwrite', s => { list.forEach(e => s.put(e)); }); }
    saveMeta(meta) { return this._tx('meta', 'readwrite', s => { s.put(JSON.parse(JSON.stringify(meta)), 'meta'); }); }
  }

  root.IdbPersistence = IdbPersistence;
})(typeof self !== 'undefined' ? self : this);
