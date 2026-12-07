(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./dates'), require('./rules'), require('./holidays'));
  else root.Projection = factory(root.Dates, root.Rules, root.Holidays);
})(typeof self !== 'undefined' ? self : this, function (Dates, Rules, Holidays) {
  'use strict';

  // Types d'absence : seul le congé annuel (CP) est déduit du solde de congés.
  const TYPES = {
    CP: { label: 'Congé annuel', code: 'C', deducts: true },
    MAL: { label: 'Maladie', code: 'M', deducts: false },
    MAT: { label: 'Maternité', code: 'Mt', deducts: false },
    PAT: { label: 'Paternité', code: 'P', deducts: false },
    FAM: { label: 'Événement familial', code: 'E', deducts: false },
    SSOL: { label: 'Sans solde', code: 'S', deducts: false },
    REC: { label: 'Récupération (jour récupéré)', code: 'R', deducts: false },
    FTR: { label: 'Férié travaillé (récup due)', code: 'T', deducts: false },
    ABS: { label: 'Absence injustifiée', code: 'A', deducts: false }
  };

  const DEFAULT_SETTINGS = {
    startYear: 2023,
    highBalance: 30,
    cashOpening: null,             // caisse : solde initial saisi à la main à la date de début (null = repris de la feuille)
    cashStart: '',                 // caisse : date à partir de laquelle le solde est calculé (vide = tout)
    payrollDays: 26,               // base de jours payés par mois (jours ouvrables lundi-samedi)
    hoursPerDay: 8,
    contractActive: {},            // valeur de la colonne « Contrat » (normalisée) → true/false (sinon heuristique)
    holidayRules: { fr: true, maCivil: false },
    sources: {
      listSheetId: '1hFIj9nO2jtZb5lUh3072hLQz6BTHRBjTsFBYnPfYdso', listGid: '1271346036',
      reliqSheetId: '1hFIj9nO2jtZb5lUh3072hLQz6BTHRBjTsFBYnPfYdso', reliqGid: '0',
      calendarSheetId: '16sq8gbZCT0_jHjyHIGYPm8FtgG19BBN34pvZGYAJEw8',
      calendarGids: { 2023: '1985389876', 2024: '809009214', 2025: '1132960758', 2026: '1510999297' },
      staffSheetId: '1XiuRLihD-ufR8Tp5hAUVgN9el7skAMypNfw9swiL7q0', staffGid: '1492524921',
      holidaySheetId: '', holidayGid: '0',
      cashSheetId: '16sq8gbZCT0_jHjyHIGYPm8FtgG19BBN34pvZGYAJEw8', cashGid: '1086332336'
    }
  };

  function sortEvents(evs) {
    return evs.slice().sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  const sg = n => (n > 0 ? '+' : '') + String(Dates.round2(n)).replace('.', ',');

  // Libellé lisible d'un événement (journal d'audit et notifications)
  function label(e, st) {
    const d = e.data || {};
    const empName = id => (st && st.employees.get(id) ? st.employees.get(id).name : id);
    switch (e.type) {
      case 'employee.set': return 'Salarié « ' + (d.name || (st && st.employees.get(e.entityId) ? st.employees.get(e.entityId).name : e.entityId)) + ' » enregistré' + (d.hire ? ' (entrée ' + Dates.fr(d.hire) + ')' : '');
      case 'absence.set':
        if (d.status === 'annule') return 'Absence retirée — ' + empName(d.empId);
        return (TYPES[d.type] ? TYPES[d.type].label : d.type) + ' ' + Dates.fr(d.start) + ' → ' + Dates.fr(d.end) + ' (' + (d.days != null ? String(d.days).replace('.', ',') : '?') + ' j) — ' + empName(d.empId);
      case 'employee.del': return 'Fiche supprimée — ' + (d.name || e.entityId);
      case 'absence.cancel': return 'Absence annulée';
      case 'adjustment.add': return 'Ajustement ' + sg(d.days) + ' j — ' + empName(d.empId) + ' : ' + (d.reason || '');
      case 'adjustment.void': return 'Ajustement annulé';
      case 'opening.set': return 'Reliquat de départ ' + String(d.days).replace('.', ',') + ' j au ' + Dates.fr(d.asOf) + ' — ' + empName(e.entityId);
      case 'rule.set': return 'Règles modifiées à partir du ' + Dates.fr(d.effectiveFrom) + (d.label ? ' — ' + d.label : '');
      case 'holiday.set': return 'Jour férié ' + Dates.fr(e.entityId) + (d.label ? ' : ' + d.label : '');
      case 'holiday.del': return 'Jour férié supprimé ' + Dates.fr(e.entityId);
      case 'payroll.set': return 'Navette de paie : saisie — ' + empName(String(e.entityId).split('|')[0]);
      case 'cash.set': return 'Caisse : ' + (d.type || 'mouvement') + ' ' + (d.amount != null ? sg(d.amount) + ' dh' : '') + (d.date ? ' (' + d.date + ')' : '');
      case 'cash.del': return 'Caisse : ligne supprimée';
      case 'cashcheck.set': return 'Caisse : contrôle du ' + e.entityId + ' — compté ' + (d.counted != null ? d.counted + ' dh' : '—');
      case 'settings.set': return 'Paramètres modifiés';
      case 'import.run': return 'Import : ' + (d.summary || '');
      default: return e.type;
    }
  }

  function emptyState() {
    return {
      employees: new Map(), absences: new Map(), adjustments: new Map(), openings: new Map(),
      deleted: new Set(), payroll: new Map(), cash: new Map(), cashDeleted: new Set(), cashChecks: new Map(), holidays: new Map(), holidayKinds: new Map(), holidayOff: new Set(), settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
      rules: [{ effectiveFrom: '1900-01-01', values: Rules.DEFAULT_RULES, label: 'Règles par défaut', base: true }],
      log: []
    };
  }

  function reduce(events) {
    const st = emptyState();
    for (const e of sortEvents(events)) {
      const d = e.data || {};
      switch (e.type) {
        case 'employee.set': {
          if (st.deleted.has(e.entityId)) { if (d.source === 'manual' && d.hire) st.deleted.delete(e.entityId); else break; }
          const prev = st.employees.get(e.entityId) || { id: e.entityId };
          st.employees.set(e.entityId, Object.assign({}, prev, d, { id: e.entityId }));
          break;
        }
        case 'absence.set': {
          if (d.empId && st.deleted.has(d.empId)) break;
          const prev = st.absences.get(e.entityId) || { id: e.entityId };
          st.absences.set(e.entityId, Object.assign({}, prev, d, { id: e.entityId }));
          break;
        }
        case 'employee.del': {
          const id = e.entityId;
          st.employees.delete(id); st.openings.delete(id); st.deleted.add(id);
          for (const [k, a] of Array.from(st.absences)) if (a.empId === id) st.absences.delete(k);
          for (const [k, a] of Array.from(st.adjustments)) if (a.empId === id) st.adjustments.delete(k);
          break;
        }
        case 'absence.cancel': {
          const a = st.absences.get(e.entityId);
          if (a) st.absences.set(e.entityId, Object.assign({}, a, { cancelled: true, status: 'annule' }));
          break;
        }
        case 'adjustment.add':
          st.adjustments.set(e.entityId, Object.assign({ id: e.entityId }, d));
          break;
        case 'adjustment.void': {
          const a = st.adjustments.get(e.entityId);
          if (a) st.adjustments.set(e.entityId, Object.assign({}, a, { voided: true }));
          break;
        }
        case 'opening.set': st.openings.set(e.entityId, Object.assign({}, d)); break;
        case 'cash.set': st.cash.set(e.entityId, Object.assign({ id: e.entityId }, st.cash.get(e.entityId), d)); st.cashDeleted.delete(e.entityId); break;
        case 'cash.del': st.cash.delete(e.entityId); if (!(d && d.gone)) st.cashDeleted.add(e.entityId); break;
        case 'cashcheck.set': if (d.counted == null) st.cashChecks.delete(e.entityId); else st.cashChecks.set(e.entityId, Object.assign({}, d)); break;
        case 'payroll.set': st.payroll.set(e.entityId, Object.assign({}, st.payroll.get(e.entityId), d)); break;
        case 'rule.set': {
          const v = { effectiveFrom: d.effectiveFrom, values: Object.assign({}, Rules.DEFAULT_RULES, d.values), label: d.label || '', reason: d.reason || '', ts: e.ts };
          const i = st.rules.findIndex(r => r.effectiveFrom === v.effectiveFrom);
          if (i >= 0) st.rules[i] = v; else st.rules.push(v);
          st.rules.sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? -1 : a.effectiveFrom > b.effectiveFrom ? 1 : 0));
          break;
        }
        case 'holiday.set': st.holidays.set(e.entityId, d.label || ''); st.holidayKinds.set(e.entityId, d.kind || 'manual'); st.holidayOff.delete(e.entityId); break;
        case 'holiday.del': st.holidays.delete(e.entityId); st.holidayKinds.delete(e.entityId); st.holidayOff.add(e.entityId); break;
        case 'settings.set': {
          const s = st.settings;
          Object.assign(s, d, { sources: Object.assign({}, s.sources, d.sources) });
          break;
        }
        default: break;
      }
      if (e.type !== 'import.run' || d.summary) {
        st.log.push({ id: e.id, ts: e.ts, device: e.device, author: e.author, type: e.type, reason: e.reason || '', text: label(e, st) });
      }
    }
    // Jours fériés programmés (France, fêtes civiles marocaines selon les réglages) : ajoutés sous
    // les dates saisies ou importées, qui gardent leur libellé ; une suppression explicite les retire.
    const yTo = new Date().getUTCFullYear() + 2;
    const years = [];
    for (let y = st.settings.startYear; y <= yTo; y++) years.push(y);
    for (const [date, g] of Holidays.generate(years, st.settings.holidayRules)) {
      if (st.holidayOff.has(date)) continue;
      if (!st.holidays.has(date)) { st.holidays.set(date, g.label); st.holidayKinds.set(date, g.kinds.join('+')); }
      else if (st.holidayKinds.get(date) === 'import') { st.holidays.set(date, g.label); st.holidayKinds.set(date, g.kinds.join('+')); }
    }
    return st;
  }

  // Un salarié est « actif » d'après la colonne Contrat (valeurs réglables), sa date d'entrée et sa sortie.
  const normContract = v => String(v == null ? '' : v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  function contractGuess(v) {
    const p = normContract(v);
    if (!p || p === '(vide)') return null;
    if (/non valide/.test(p)) return null;
    if (/(demission|sorti|fin de|licenci|depart|inactif|termine|rupture|retrait|ancien|radie|abandon|decede|retraite)/.test(p)) return false;
    if (/(cdi|cdd|ctt|stage|anapec|apprenti|essai|interim|saison|extra|temps|actif|en poste|permanent)/.test(p)) return true;
    return null;
  }
  function contractActive(settings, v) {
    const m = (settings && settings.contractActive) || {};
    const k = normContract(v);
    if (k in m) return !!m[k];
    const g = contractGuess(v);
    return g == null ? null : g;      // null = à décider
  }
  function isActive(emp, settings, todayIso) {
    if (emp.hire && emp.hire > todayIso) return false;
    if (emp.exit && emp.exit < todayIso) return false;
    const c = contractActive(settings, emp.contract);
    return c == null ? !emp.contract : c; // contrat inconnu : actif seulement si aucun contrat renseigné
  }

  const isValid = a => a.status === 'valide' && !a.cancelled;
  const halfSet = a => new Set(a.half || []);
  function daysOf(a, pred) {
    const h = halfSet(a);
    let n = 0;
    for (const d of a.dates || []) if (!pred || pred(d)) n += a.hours ? (a.days || 0) : h.has(d) ? 0.5 : 1;
    return n;
  }

  function accrualMonths(st, emp, year) {
    const op = st.openings.get(emp.id);
    const asOf = op ? op.asOf : null;
    const hire = emp.hire ? Dates.parse(emp.hire) : null;
    const out = [];
    for (let m = 0; m < 12; m++) {
      const endIso = Dates.iso(Dates.endOfMonth(year, m));
      if (asOf && endIso <= asOf) continue;
      if (emp.exit && emp.exit < Dates.iso(Dates.utc(year, m, 1))) continue;
      const r = Rules.rulesAt(st.rules, endIso);
      const a = Rules.monthAccrual(hire, year, m, r);
      if (a.days > 0) out.push({ year, month: m, days: a.days, annual: a.annual });
    }
    return out;
  }

  // Soldes année par année depuis startYear
  function yearRows(st, empId, today) {
    const emp = st.employees.get(empId);
    const startYear = st.settings.startYear;
    const lastYear = today.getUTCFullYear();
    const todayIso = Dates.iso(today);
    const op = st.openings.get(empId);
    const hire = emp.hire ? Dates.parse(emp.hire) : null;
    const hireY = hire ? hire.getUTCFullYear() : startYear;
    const warnings = [];
    if (!hire) warnings.push('Date d\'entrée manquante');
    if (!op && hireY < startYear) warnings.push('Reliquat de départ au 31/12/' + (startYear - 1) + ' manquant : 0 utilisé');
    let bal = op ? op.days : 0;
    const rows = [];
    for (let y = startYear; y <= lastYear; y++) {
      if (hireY > y) { rows.push({ year: y, started: false }); continue; }
      // Limite du report (règle) : le solde reporté au 1er janvier ne dépasse pas le droit de l'année précédente
      let expired = 0;
      const prevRow = rows[rows.length - 1];
      if (y > startYear && prevRow && prevRow.started && Rules.rulesAt(st.rules, y + '-01-01').carryLimit === 'oneYear' && bal > prevRow.droit) {
        expired = Dates.round2(bal - Math.max(0, prevRow.droit));
        bal = Dates.round2(bal - expired);
      }
      const ms = accrualMonths(st, emp, y);
      const droit = Dates.round2(ms.reduce((s, x) => s + x.days, 0));
      // Rien n'est acquis tant que le salarié n'est pas entré (entrée postérieure à aujourd'hui)
      const entered = !hire || hire <= today;
      const acquis = entered ? Dates.round2(ms.filter(x => y < lastYear || x.month <= today.getUTCMonth()).reduce((s, x) => s + x.days, 0)) : 0;
      let adj = 0, adjAjd = 0;
      for (const a of st.adjustments.values()) {
        if (a.empId !== empId || a.voided || !a.date || a.date.slice(0, 4) !== String(y)) continue;
        adj += a.days;
        if (a.date <= todayIso) adjAjd += a.days;
      }
      let pris = 0, prisAjd = 0;
      const byType = {};
      for (const a of st.absences.values()) {
        if (a.empId !== empId || !isValid(a)) continue;
        const inY = d => d.slice(0, 4) === String(y);
        const n = daysOf(a, inY);
        if (!n) continue;
        byType[a.type] = (byType[a.type] || 0) + n;
        if (TYPES[a.type] && TYPES[a.type].deducts) {
          pris += n;
          prisAjd += daysOf(a, d => inY(d) && d <= todayIso);
        }
      }
      const solde = Dates.round2(bal + droit + adj - pris);
      const soldeAjd = y === lastYear ? Dates.round2(bal + acquis + adjAjd - prisAjd) : solde;
      rows.push({
        year: y, started: true, report: Dates.round2(bal), expired, droit, acquis,
        adj: Dates.round2(adj), pris: Dates.round2(pris), prisAjd: Dates.round2(prisAjd),
        planifie: Dates.round2(pris - prisAjd), solde, soldeAjd, byType,
        annualRate: ms.length ? ms[ms.length - 1].annual : null
      });
      bal = solde;
    }
    const cur = rows[rows.length - 1];
    if (cur && cur.started && cur.annualRate && cur.soldeAjd > 2 * cur.annualRate + 0.001 && Rules.rulesAt(st.rules, todayIso).carryLimit !== 'oneYear') {
      warnings.push('Solde de ' + String(cur.soldeAjd).replace('.', ',') + ' j supérieur au cumul de 2 ans (' + String(Dates.round2(2 * cur.annualRate)).replace('.', ',') + ' j, art. 240) : vérifiez les congés pris ou activez la limite de report dans Règles');
    }
    return { rows, warnings, current: cur };
  }

  // Récupérations : jours fériés travaillés (dus) moins jours récupérés ; jamais décomptés des congés
  function recupBalance(st, empId) {
    let due = 0, taken = 0;
    for (const a of st.absences.values()) {
      if (a.empId !== empId || !isValid(a)) continue;
      if (a.type === 'FTR') due += daysOf(a); else if (a.type === 'REC') taken += daysOf(a);
    }
    return { due: Dates.round2(due), taken: Dates.round2(taken), balance: Dates.round2(due - taken) };
  }

  // Grand livre : mouvements jusqu'à aujourd'hui, avec solde courant
  function ledger(st, empId, today) {
    const emp = st.employees.get(empId);
    const startYear = st.settings.startYear;
    const lastYear = today.getUTCFullYear();
    const todayIso = Dates.iso(today);
    const op = st.openings.get(empId);
    const lines = [];
    if (op) lines.push({ date: op.asOf, order: 0, kind: 'opening', label: 'Reliquat de départ', delta: op.days });
    const hireDate = emp.hire ? Dates.parse(emp.hire) : null;
    for (let y = startYear; y <= lastYear; y++) {
      for (const m of accrualMonths(st, emp, y)) {
        if (y === lastYear && m.month > today.getUTCMonth()) continue;
        if (hireDate && hireDate > today) continue;
        const end = Dates.iso(Dates.endOfMonth(y, m.month));
        lines.push({
          date: end > todayIso ? todayIso : end, order: 1, kind: 'accrual', year: y, month: m.month,
          label: 'Acquisition ' + String(m.month + 1).padStart(2, '0') + '/' + y + ' (' + String(Dates.round2(m.annual)).replace('.', ',') + ' j/an)',
          delta: m.days
        });
      }
    }
    for (const r of yearRows(st, empId, today).rows) {
      if (r.started && r.expired > 0) lines.push({ date: r.year + '-01-01', order: 0.5, kind: 'expiry', label: 'Report expiré au 01/01/' + r.year + ' (cumul limité à 2 ans, art. 240)', delta: -r.expired });
    }
    for (const a of st.adjustments.values()) {
      if (a.empId !== empId || a.voided || a.date > todayIso || a.date.slice(0, 4) < String(startYear)) continue;
      lines.push({ date: a.date, order: 2, kind: 'adjustment', label: 'Ajustement : ' + (a.reason || ''), delta: a.days, ref: a.id });
    }
    for (const a of st.absences.values()) {
      if (a.empId !== empId || !isValid(a)) continue;
      const t = TYPES[a.type] || { label: a.type, deducts: false };
      const n = daysOf(a, d => d <= todayIso && d.slice(0, 4) >= String(startYear));
      if (!n) continue;
      lines.push({
        date: a.dates.filter(d => d <= todayIso)[0] || a.start, order: 3, kind: 'absence',
        label: t.label + ' ' + Dates.fr(a.start) + ' → ' + Dates.fr(a.end) + (a.source === 'import' ? ' (import)' : ''),
        delta: t.deducts ? -n : 0, days: n, ref: a.id
      });
    }
    lines.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.order - b.order));
    let bal = 0;
    for (const l of lines) { bal += l.delta; l.balance = Dates.round2(bal); }
    return lines;
  }

  // Simulation d'un changement de règle : écart de solde par salarié
  function simulateRule(events, ruleData, today) {
    const before = reduce(events);
    const after = reduce(events.concat([{ id: 'zz-sim', ts: '9999-12-31T00:00:00.000Z', device: 'sim', type: 'rule.set', entityId: 'rule', data: ruleData }]));
    const out = [];
    for (const id of before.employees.keys()) {
      const b = yearRows(before, id, today).current;
      const a = yearRows(after, id, today).current;
      if (!b || !a || !b.started) continue;
      const e = before.employees.get(id);
      out.push({ id, matricule: e.matricule, name: e.name, deltaAjd: Dates.round2(a.soldeAjd - b.soldeAjd), deltaYearEnd: Dates.round2(a.solde - b.solde), soldeAjdAfter: a.soldeAjd });
    }
    out.sort((x, y) => x.matricule - y.matricule);
    return out;
  }

  return { TYPES, DEFAULT_SETTINGS, sortEvents, reduce, label, yearRows, ledger, simulateRule, accrualMonths, isValid, daysOf, recupBalance, normContract, contractGuess, contractActive, isActive };
});
