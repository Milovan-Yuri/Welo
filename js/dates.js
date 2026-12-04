(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Dates = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const DAY = 86400000;

  function utc(y, m, d) { return new Date(Date.UTC(y, m, d)); } // m : 0-11

  function mk(y, m, d) {
    const dt = utc(y, m - 1, d);
    return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt : null;
  }

  // Accepte jj/mm/aaaa ou aaaa-mm-jj (ou un objet Date)
  function parse(s) {
    if (s instanceof Date) return s;
    if (s == null) return null;
    s = String(s).trim();
    let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m) return mk(+m[3], +m[2], +m[1]);
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return mk(+m[1], +m[2], +m[3]);
    return null;
  }

  function iso(d) { return d.toISOString().slice(0, 10); }
  function fr(x) {
    const d = typeof x === 'string' ? parse(x) : x;
    return d ? iso(d).split('-').reverse().join('/') : '';
  }
  function round2(n) { return Math.round(n * 100) / 100; }
  function addDays(d, n) { return new Date(d.getTime() + n * DAY); }
  function isWorkday(d) { const g = d.getUTCDay(); return g >= 1 && g <= 5; } // lundi-vendredi
  function endOfMonth(y, m) { return utc(y, m + 1, 0); }
  function today() { const n = new Date(); return utc(n.getFullYear(), n.getMonth(), n.getDate()); }

  function fullYears(hire, ref) {
    let y = ref.getUTCFullYear() - hire.getUTCFullYear();
    const dm = ref.getUTCMonth() - hire.getUTCMonth();
    if (dm < 0 || (dm === 0 && ref.getUTCDate() < hire.getUTCDate())) y--;
    return Math.max(0, y);
  }

  function completedMonths(hire, ref) {
    if (ref < hire) return 0;
    let m = (ref.getUTCFullYear() - hire.getUTCFullYear()) * 12 + (ref.getUTCMonth() - hire.getUTCMonth());
    if (ref.getUTCDate() < hire.getUTCDate()) m--;
    return Math.max(0, m);
  }

  // Jours décomptés entre deux dates (inclus) : lundi-vendredi hors jours fériés
  function workdaysBetween(startIso, endIso, holidays) {
    const out = [];
    const s = parse(startIso);
    const e = parse(endIso);
    if (!s || !e || e < s) return out;
    for (let t = s.getTime(); t <= e.getTime(); t += DAY) {
      const d = new Date(t);
      const k = iso(d);
      if (isWorkday(d) && !(holidays && holidays.has(k))) out.push(k);
    }
    return out;
  }

  function nextWorkday(d, holidays) {
    let x = addDays(d, 1);
    while (!isWorkday(x) || (holidays && holidays.has(iso(x)))) x = addDays(x, 1);
    return x;
  }

  // Regroupe des jours ouvrés en plages consécutives (week-ends et fériés ne coupent pas une plage)
  function runs(dates, holidays) {
    const sorted = Array.from(new Set(dates)).sort();
    const out = [];
    let cur = null;
    for (const k of sorted) {
      if (cur && iso(nextWorkday(parse(cur[cur.length - 1]), holidays)) === k) cur.push(k);
      else { cur = [k]; out.push(cur); }
    }
    return out;
  }

  return { utc, parse, iso, fr, round2, addDays, isWorkday, endOfMonth, today, fullYears, completedMonths, workdaysBetween, nextWorkday, runs };
});
