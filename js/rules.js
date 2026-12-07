(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./dates'));
  else root.Rules = factory(root.Dates);
})(typeof self !== 'undefined' ? self : this, function (Dates) {
  'use strict';

  // Règles du Code du travail marocain (loi 65-99) : 1,5 j/mois (18 j/an), +1,5 j par
  // période de 5 ans de service, plafond 30 j. À valider par votre conseil RH/juridique.
  const DEFAULT_RULES = {
    baseAnnual: 18,
    seniorityStep: 5,
    seniorityBonus: 1.5,
    maxAnnual: 30,
    // 'anniversary' : le nouveau taux s'applique dès le mois de l'anniversaire (prorata)
    // 'january'     : palier pris en compte au 1er janvier de l'année
    // 'december'    : palier pris en compte au 31 décembre (toute l'année)
    seniorityMethod: 'anniversary',
    // 'entry'     : le mois d'entrée compte en entier ; 'completed' : mois révolus seulement
    monthMode: 'entry',
    // 'none' : les congés non pris se cumulent sans limite ; 'oneYear' : au 1er janvier, le report est
    // plafonné au droit de l'année précédente (cumul sur 2 années consécutives, art. 240)
    carryLimit: 'none'
  };

  const CARRY_LABELS = { none: 'Report illimité (pas d\'expiration)', oneYear: 'Report limité à l\'année précédente (art. 240, cumul sur 2 ans)' };

  const METHOD_LABELS = {
    anniversary: 'Prorata à la date anniversaire',
    january: 'Au 1er janvier de l\'année',
    december: 'Au 31 décembre de l\'année'
  };

  // Jeu de règles en vigueur à une date (versions triées par effectiveFrom)
  function rulesAt(versions, isoDate) {
    let cur = DEFAULT_RULES;
    for (const v of versions) {
      if (v.effectiveFrom <= isoDate) cur = Object.assign({}, DEFAULT_RULES, v.values);
      else break;
    }
    return cur;
  }

  function annualRate(hire, year, month, rules) {
    let ref;
    if (rules.seniorityMethod === 'january') ref = Dates.utc(year, 0, 1);
    else if (rules.seniorityMethod === 'december') ref = Dates.utc(year, 11, 31);
    else ref = Dates.endOfMonth(year, month);
    const tiers = hire ? Math.floor(Dates.fullYears(hire, ref) / rules.seniorityStep) : 0;
    return Math.min(rules.baseAnnual + tiers * rules.seniorityBonus, rules.maxAnnual);
  }

  // Droit créé par le mois (year, month 0-11) pour un salarié entré le `hire`
  function monthAccrual(hire, year, month, rules) {
    const mEnd = Dates.endOfMonth(year, month);
    const annual = annualRate(hire, year, month, rules);
    if (!hire) return { days: annual / 12, annual };
    if (hire > mEnd) return { days: 0, annual };
    if (rules.monthMode === 'completed') {
      const prevEnd = Dates.endOfMonth(month === 0 ? year - 1 : year, month === 0 ? 11 : month - 1);
      const counted = Dates.completedMonths(hire, mEnd) - Dates.completedMonths(hire, prevEnd) > 0;
      return { days: counted ? annual / 12 : 0, annual };
    }
    return { days: annual / 12, annual };
  }

  return { DEFAULT_RULES, METHOD_LABELS, CARRY_LABELS, rulesAt, annualRate, monthAccrual };
});
