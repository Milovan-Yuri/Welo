(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./dates'));
  else root.Match = factory(root.Dates);
})(typeof self !== 'undefined' ? self : this, function (Dates) {
  'use strict';

  function normName(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toUpperCase().replace(/\s+/g, ' ').trim();
  }
  function letters(s) { return normName(s).replace(/[^A-Z]/g, ''); }

  function lev(a, b) {
    const dp = [];
    for (let i = 0; i <= a.length; i++) dp[i] = [i];
    for (let j = 1; j <= b.length; j++) dp[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
    }
    return dp[a.length][b.length];
  }

  // Rapproche un salarié d'une ligne d'un autre onglet (les noms varient d'une feuille à l'autre) :
  // 1) même date d'entrée  2) nom proche (distance d'édition, ou nom contenu dans l'autre)
  // target/candidates : { name, hire: Date|null }
  function findMatch(target, candidates) {
    if (!candidates || !candidates.length) return null;
    const tl = letters(target.name);
    const score = c => {
      const cl = letters(c.name);
      let d = lev(tl, cl);
      if (tl.includes(cl) || cl.includes(tl)) d = Math.min(d, 1);
      return d;
    };
    if (target.hire) {
      const same = candidates.filter(c => c.hire && Dates.iso(c.hire) === Dates.iso(target.hire));
      if (same.length === 1) return same[0];
      if (same.length > 1) return same.slice().sort((a, b) => score(a) - score(b))[0];
    }
    let best = null;
    let bestD = Infinity;
    for (const c of candidates) {
      const d = score(c);
      if (d < bestD) { bestD = d; best = c; }
    }
    return bestD <= Math.max(3, Math.round(tl.length * 0.2)) ? best : null;
  }

  // Deux noms peuvent désigner la même personne (ordre prénom/nom libre, prénoms abrégés ou composés) :
  // ils partagent au moins un mot (ou un mot contenu dans l'autre, 3 lettres minimum).
  function compatible(a, b) {
    const ta = normName(a).split(/[^A-Z]+/).filter(w => w.length >= 3);
    const tb = normName(b).split(/[^A-Z]+/).filter(w => w.length >= 3);
    return ta.some(x => tb.some(y => x === y || x.includes(y) || y.includes(x) || lev(x, y) <= 1));
  }

  return { normName, letters, lev, findMatch, compatible };
});
