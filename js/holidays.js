(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./dates'));
  else root.Holidays = factory(root.Dates);
})(typeof self !== 'undefined' ? self : this, function (Dates) {
  'use strict';

  // Dimanche de Pâques (algorithme grégorien anonyme)
  function easter(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
    return Dates.utc(y, month - 1, day);
  }
  const fixed = (y, m, d) => Dates.iso(Dates.utc(y, m - 1, d));

  function french(y) {
    const p = easter(y);
    return [
      [fixed(y, 1, 1), 'Jour de l\'An'],
      [Dates.iso(Dates.addDays(p, 1)), 'Lundi de Pâques'],
      [fixed(y, 5, 1), 'Fête du Travail'],
      [fixed(y, 5, 8), 'Victoire 1945'],
      [Dates.iso(Dates.addDays(p, 39)), 'Ascension'],
      [Dates.iso(Dates.addDays(p, 50)), 'Lundi de Pentecôte'],
      [fixed(y, 7, 14), 'Fête nationale (FR)'],
      [fixed(y, 8, 15), 'Assomption'],
      [fixed(y, 11, 1), 'Toussaint'],
      [fixed(y, 11, 11), 'Armistice 1918'],
      [fixed(y, 12, 25), 'Noël']
    ];
  }

  // Fêtes civiles marocaines à date fixe (les fêtes religieuses suivent le calendrier hijri : à saisir)
  function moroccanCivil(y) {
    return [
      [fixed(y, 1, 1), 'Nouvel An'],
      [fixed(y, 1, 11), 'Manifeste de l\'Indépendance'],
      [fixed(y, 5, 1), 'Fête du Travail'],
      [fixed(y, 7, 30), 'Fête du Trône'],
      [fixed(y, 8, 14), 'Allégeance Oued Eddahab'],
      [fixed(y, 8, 20), 'Révolution du Roi et du Peuple'],
      [fixed(y, 8, 21), 'Fête de la Jeunesse'],
      [fixed(y, 11, 6), 'Marche Verte'],
      [fixed(y, 11, 18), 'Fête de l\'Indépendance']
    ];
  }

  const DEFAULT_RULES = { fr: true, maCivil: false };

  // Jours fériés programmés pour les années demandées : Map date → { label, kinds:[...] }
  function generate(years, rules) {
    const r = Object.assign({}, DEFAULT_RULES, rules || {});
    const out = new Map();
    const add = (list, kind) => list.forEach(([d, label]) => {
      const cur = out.get(d);
      if (cur) { if (!cur.kinds.includes(kind)) cur.kinds.push(kind); } else out.set(d, { label, kinds: [kind] });
    });
    years.forEach(y => {
      if (r.fr) add(french(y), 'fr');
      if (r.maCivil) add(moroccanCivil(y), 'ma');
    });
    return out;
  }

  const MONTHS = { janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12 };
  const plain = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  // Extrait les dates d'un texte (jj/mm/aaaa, aaaa-mm-jj, « 20 mars 2026 »). Renvoie { dates:[iso], rest }.
  function extractDates(text) {
    let rest = String(text);
    const dates = [];
    const take = (re, fn) => { rest = rest.replace(re, (...m) => { const d = fn(m); if (d) dates.push(Dates.iso(d)); return ' '; }); };
    take(/(\d{4})-(\d{2})-(\d{2})/g, m => Dates.parse(m[0]));
    take(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/g, m => Dates.parse(m[1] + '/' + m[2] + '/' + m[3]));
    rest = rest.replace(/(\d{1,2})(?:er)?\s+([A-Za-zéûèôîàç]+)\s+(\d{4})/g, (all, d, mo, y) => {
      const n = MONTHS[plain(mo)];
      const dt = n ? Dates.parse(d + '/' + n + '/' + y) : null;
      if (dt) { dates.push(Dates.iso(dt)); return ' '; }
      return all;
    });
    return { dates, rest };
  }

  // Tableau collé ou lu depuis une feuille : une ligne = une ou plusieurs dates + un libellé.
  // lines : tableau de chaînes ou de tableaux de cellules.
  function parseTable(lines) {
    const items = [];
    for (const ln of lines) {
      const text = Array.isArray(ln) ? ln.map(c => String(c == null ? '' : c).trim()).filter(Boolean).join(' | ') : String(ln);
      const { dates, rest } = extractDates(text);
      if (!dates.length) continue;
      const label = rest.replace(/[|;\t,]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s\-–:]+|[\s\-–:]+$/g, '');
      for (const d of dates) items.push({ date: d, label: label || 'Jour férié' });
    }
    return items;
  }

  return { easter, french, moroccanCivil, generate, extractDates, parseTable, DEFAULT_RULES };
});
