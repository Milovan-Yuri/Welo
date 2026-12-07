(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./dates'));
  else root.Cash = factory(root.Dates);
})(typeof self !== 'undefined' ? self : this, function (Dates) {
  'use strict';

  // Types de mouvement proposés dans le formulaire ; sens par défaut (+1 entrée, −1 sortie)
  const KINDS = [
    ['Achat', -1], ['Dépôt', 1], ['Retrait', -1]
  ];

  // Sens imposé par le type : dépôt / entrée = positif ; achat / retrait / sortie = négatif ; autre type : null
  function signFor(type) {
    const t = norm(type);
    if (/^(depot|versement|alimentation|entree|autre entree|report)/.test(t)) return 1;
    if (/^(achat|retrait|sortie|autre sortie|depense)/.test(t)) return -1;
    return null;
  }
  // Dans la feuille, la colonne Montant TTC est inversée : négatif = dépôt, positif = achat / retrait.
  // Type connu : le type décide du sens. Type vide : le signe de la feuille décide (positif → Achat, négatif → Dépôt).
  function fromSheet(type, raw) {
    const sg = signFor(type);
    if (sg) return { type, amount: Dates.round2(sg * Math.abs(raw)) };
    return raw > 0 ? { type: type || 'Achat', amount: Dates.round2(-raw) } : { type: type || 'Dépôt', amount: Dates.round2(-raw) };
  }
  const withSign = (type, amount) => { const sg = signFor(type); return sg ? Dates.round2(sg * Math.abs(amount)) : amount; };

  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  // « dh10 000,00 », « -dh5 000,00 », « (dh5,00) », « 1 250.5 MAD » → nombre (null si vide)
  function parseMoney(s) {
    if (s == null) return null;
    let t = String(s).replace(/[  ]/g, ' ').trim();
    if (!t) return null;
    const neg = /^\(.*\)$/.test(t) || /(^|\s)-/.test(t) || /−/.test(t);
    t = t.replace(/[^0-9,.]/g, '');
    if (!t) return null;
    if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
    else if (t.includes(',')) t = t.replace(',', '.');
    const n = parseFloat(t);
    return isNaN(n) ? null : Dates.round2(neg ? -n : n);
  }

  function parseDate(s) {
    const m = String(s || '').trim().match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/);
    if (m) { const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; return y + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[1]).padStart(2, '0'); }
    const i = String(s || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    return i ? i[0] : null;
  }

  const FIELDS = {
    type: ['type de mouvement', 'mouvement', 'type'], who: ['qui'], date: ['date'], invoice: ['numero de facture', 'n facture', 'facture'],
    supplier: ['fournisseur'], detail: ['detail', 'libelle'], ttc: ['montant ttc', 'ttc', 'montant'], remis: ['remis'], ht: ['montant ht', 'ht'],
    tva: ['tva'], balance: ['solde caisse', 'solde']
  };

  function parseCashRows(rows) {
    let hi = -1, map = null;
    for (let i = 0; i < Math.min(rows.length, 30) && hi < 0; i++) {
      const cells = (rows[i] || []).map(norm);
      const m = {};
      for (const k of Object.keys(FIELDS)) { const j = cells.findIndex(c => FIELDS[k].some(a => c === a || (a.length > 5 && c.startsWith(a)))); if (j >= 0 && !Object.values(m).includes(j)) m[k] = j; }
      if ('date' in m && 'ttc' in m) { hi = i; map = m; }
    }
    if (hi < 0) throw new Error('Journal de caisse : colonnes « Date » et « Montant TTC » introuvables');
    const entries = [];
    let ignored = 0;
    for (let i = hi + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      const g = k => (k in map ? String(r[map[k]] == null ? '' : r[map[k]]).trim() : '');
      const date = parseDate(g('date')), amount = parseMoney(g('ttc'));
      if (!date || amount == null) { if (r.some(c => String(c || '').trim())) ignored++; continue; }
      const conv = fromSheet(g('type'), amount);
      entries.push({
        row: i, date, type: conv.type, rawType: g('type'), raw: amount, who: g('who'), invoice: g('invoice'), supplier: g('supplier'), detail: g('detail'), amount: conv.amount,
        ht: parseMoney(g('ht')), tva: parseMoney(g('tva')), remis: g('remis'), sheetBalance: parseMoney(g('balance'))
      });
    }
    return { entries, ignored, columns: map };
  }

  function hash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); }

  // Importe sans doublon ni écrasement : même ligne → même identifiant. Une ligne modifiée ou supprimée dans le portail n'est pas rétablie.
  function plan(parsed, st) {
    const events = [], rep = { added: [], removed: [], skipped: 0, opening: null, check: null };
    const seen = new Map(), want = new Set();
    const start = (st.settings && st.settings.cashStart) || '';
    const ents = parsed.entries.filter(e => !start || e.date >= start);
    rep.before = parsed.entries.length - ents.length; rep.undated = parsed.ignored || 0;
    const first = ents.find(e => e.sheetBalance != null);
    const fmt = n => String(Dates.round2(n)).replace('.', ',');
    // solde d'ouverture : ce que la feuille avait déjà avant la première ligne
    const manualOpen = st.settings && st.settings.cashOpening != null && st.settings.cashOpening !== '';
    if (first && !manualOpen) {
      const open = Dates.round2(first.sheetBalance - first.amount);
      if (Math.abs(open) > 0.004) {
        const id = 'cash-imp-open';
        want.add(id);
        const cur = st.cash.get(id);
        if (!st.cashDeleted.has(id) && (!cur || (!cur.locked && (cur.amount !== open || cur.date !== first.date)))) {
          events.push({ type: 'cash.set', entityId: id, data: { date: first.date, type: 'Report', who: '', detail: 'Solde repris de la feuille avant le ' + first.date, amount: open, ord: -1, imported: true } });
          rep.opening = open;
        }
      }
    }
    ents.forEach((e, idx) => {
      const base = hash([e.date, e.rawType, e.invoice, e.supplier, e.detail, e.raw].join('|'));
      const n = (seen.get(base) || 0) + 1; seen.set(base, n);
      const id = 'cash-imp-' + base + '-' + n;
      want.add(id);
      if (st.cashDeleted.has(id)) { rep.skipped++; return; }
      const cur = st.cash.get(id);
      if (cur) { if (!cur.locked && (cur.amount !== e.amount || cur.type !== e.type)) events.push({ type: 'cash.set', entityId: id, data: { amount: e.amount, type: e.type } }); return; }
      events.push({ type: 'cash.set', entityId: id, data: { date: e.date, type: e.type, who: e.who, invoice: e.invoice, supplier: e.supplier, detail: e.detail, amount: e.amount, ht: e.ht, tva: e.tva, remis: e.remis, ord: idx, imported: true } });
      rep.added.push(e.date + ' · ' + (e.type || '—') + ' · ' + fmt(e.amount) + ' dh' + (e.supplier ? ' · ' + e.supplier : ''));
    });
    for (const c of st.cash.values()) {
      if (c.imported && !c.locked && !want.has(c.id)) { events.push({ type: 'cash.del', entityId: c.id, data: { gone: true } }); rep.removed.push(c.date + ' · ' + fmt(c.amount) + ' dh'); }
    }
    const last = ents.slice().reverse().find(e => e.sheetBalance != null);
    if (last) rep.check = { sheetBalance: last.sheetBalance, date: last.date };
    return { events, report: rep, changes: events.length };
  }

  // Grand livre : tri date puis ordre de saisie, solde cumulé après chaque ligne
  function ledger(entries) {
    const rows = entries.filter(e => !e.deleted).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.ord || 0) - (b.ord || 0) || (a.id < b.id ? -1 : 1)));
    let bal = 0;
    for (const r of rows) { bal = Dates.round2(bal + r.amount); r.balance = bal; }
    return rows;
  }

  function summary(rows, from, to) {
    let inn = 0, out = 0;
    for (const r of rows) if (r.type !== 'Report' && (!from || r.date >= from) && (!to || r.date <= to)) { if (r.amount >= 0) inn += r.amount; else out += r.amount; }
    return { in: Dates.round2(inn), out: Dates.round2(-out), net: Dates.round2(inn + out) };
  }

  // Solde théorique à la fin d'une date donnée (pour le contrôle de caisse)
  function balanceAt(rows, date) {
    let b = 0;
    for (const r of rows) if (r.date <= date) b = r.balance;
    return b;
  }

  return { fromSheet, signFor, withSign, KINDS, parseMoney, parseDate, parseCashRows, plan, ledger, summary, balanceAt };
});
