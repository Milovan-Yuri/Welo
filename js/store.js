(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./projection'));
  else root.Store = factory(root.Projection);
})(typeof self !== 'undefined' ? self : this, function (Projection) {
  'use strict';

  // Persistance en mémoire (tests, ou repli si IndexedDB est indisponible)
  class MemoryPersistence {
    constructor() { this.events = new Map(); this.meta = {}; }
    async load() { return { events: Array.from(this.events.values()), meta: JSON.parse(JSON.stringify(this.meta)) }; }
    async saveEvents(list) { for (const e of list) this.events.set(e.id, e); }
    async saveMeta(meta) { this.meta = JSON.parse(JSON.stringify(meta)); }
  }

  function rand(n) { return Math.random().toString(36).slice(2, 2 + n).padEnd(n, '0'); }

  // Journal d'événements en ajout seul : la source de vérité. L'état (salariés, soldes…) en est déduit.
  class Store {
    constructor(persistence, opts) {
      this.p = persistence;
      this.events = [];
      this.ids = new Set();
      this.meta = {};
      this.listeners = [];
      this.clock = (opts && opts.clock) || (() => new Date().toISOString());
      this._state = null;
    }

    static async open(persistence, opts) {
      const s = new Store(persistence, opts);
      const loaded = await persistence.load();
      s.meta = Object.assign({ pushedIds: [], seenFiles: [], notifications: [], lastSync: null, author: '' }, loaded.meta);
      if (!s.meta.deviceId) { s.meta.deviceId = 'd' + rand(6); await persistence.saveMeta(s.meta); }
      for (const e of loaded.events) {
        s.events.push(e); s.ids.add(e.id);
        if (e.device === s.meta.deviceId && (!s.lastTs || e.ts > s.lastTs)) s.lastTs = e.ts;
      }
      return s;
    }

    get deviceId() { return this.meta.deviceId; }
    onChange(fn) { this.listeners.push(fn); }
    _emit() { this._state = null; this.listeners.forEach(fn => fn()); }

    newId(prefix) { return (prefix || 'x') + '-' + Date.now().toString(36) + rand(5); }

    // Ajoute un événement local ; renvoie l'événement
    append(type, entityId, data, reason) {
      // Horodatage jamais décroissant sur un appareil, et numéro de séquence dans l'identifiant :
      // deux événements créés dans la même milliseconde sont toujours rejoués dans l'ordre de création.
      let ts = this.clock();
      if (this.lastTs && ts < this.lastTs) ts = this.lastTs;
      this.lastTs = ts;
      this.seq = (this.seq || 0) + 1;
      const e = {
        id: ts.replace(/[-:.TZ]/g, '') + '-' + this.seq.toString(36).padStart(6, '0') + '-' + this.deviceId,
        ts, device: this.deviceId, author: this.meta.author || '', type, entityId, data: data || {}, reason: reason || ''
      };
      this.events.push(e);
      this.ids.add(e.id);
      this.p.saveEvents([e]);
      this._emit();
      return e;
    }

    appendMany(list) {
      const out = list.map(x => this.append(x.type, x.entityId, x.data, x.reason));
      return out;
    }

    // Fusionne des événements distants (dédoublonnage par identifiant)
    merge(remote) {
      const added = [];
      for (const e of remote) {
        if (this.ids.has(e.id)) continue;
        this.events.push(e);
        this.ids.add(e.id);
        added.push(e);
      }
      if (added.length) { this.p.saveEvents(added); this._emit(); }
      return added;
    }

    unpushed() {
      const pushed = new Set(this.meta.pushedIds);
      return this.events.filter(e => e.device === this.deviceId && !pushed.has(e.id));
    }
    markPushed(ids) { this.meta.pushedIds.push(...ids); this.saveMeta(); }
    saveMeta() { return this.p.saveMeta(this.meta); }

    addNotification(text) {
      this.meta.notifications.unshift({ id: this.newId('n'), ts: this.clock(), text, read: false });
      this.meta.notifications = this.meta.notifications.slice(0, 100);
      this.saveMeta();
      this._emit();
    }

    state() {
      if (!this._state) this._state = Projection.reduce(this.events);
      return this._state;
    }
  }

  return { Store, MemoryPersistence };
});
