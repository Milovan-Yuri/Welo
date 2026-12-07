(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./dates'), require('./projection'));
  else root.Payroll = factory(root.Dates, root.Projection);
})(typeof self !== 'undefined' ? self : this, function (Dates, Projection) {
  'use strict';

  // Colonnes du modèle « Navette de Paie » (ligne 8) : les trois colonnes de saisie manuelle viennent du journal.
  const COLUMNS = [
    ['hire', 'Date Embauche'], ['seniority', 'Ancienneté'], ['matricule', 'Matricule'], ['lastName', 'Nom'], ['firstName', 'Prénom'], ['job', 'Fonction'],
    ['salaryNet', 'Salaire net base'], ['bonusAttendance', 'Prime assiduité'], ['bonusPerf', 'Prime Rendement'], ['blank', ''],
    ['extra', 'Extra / Prime Intervention N2'], ['sunday', 'Gestion Standard Dimanche'], ['saturday', 'Gestion Hotline Samedi'], ['advance', 'Avance à retrancher'],
    ['worked', 'Jours travaillés'], ['cp', 'Congés payés'], ['absence', 'Absence'], ['otherDeduction', 'Autre retenue'], ['cumul', 'Congés cumulés'], ['obs', 'Obs']
  ];
  const MANUAL = ['extra', 'sunday', 'saturday', 'advance', 'otherDeduction'];
  const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

  // « Abdelhamid BOUNNA » ou « BOUNNA ABDELHAMID » : les mots en capitales forment le nom
  function splitName(full) {
    const w = String(full || '').trim().split(/\s+/).filter(Boolean);
    if (w.length < 2) return { last: w[0] || '', first: '' };
    const up = w.map(x => x === x.toUpperCase() && /[A-ZÀ-Ý]/.test(x));
    if (up.every(Boolean)) return { last: w[0], first: w.slice(1).join(' ') };
    if (up.some(Boolean)) return { last: w.filter((_, i) => up[i]).join(' '), first: w.filter((_, i) => !up[i]).join(' ') };
    return { last: w[w.length - 1], first: w.slice(0, -1).join(' ') };
  }

  // Jours lundi-samedi (base de paie) entre deux dates incluses
  function monSat(from, to) {
    let n = 0;
    for (let t = from.getTime(); t <= to.getTime(); t += 86400000) if (new Date(t).getUTCDay() !== 0) n++;
    return n;
  }

  // opts : { company ('' = sans société, null = toutes), year, month (0-11), baseDays, hoursPerDay, includeFormer }
  function build(st, opts, today) {
    const y = opts.year, m = opts.month;
    const from = Dates.utc(y, m, 1), to = Dates.endOfMonth(y, m);
    const fromIso = Dates.iso(from), toIso = Dates.iso(to);
    const base = opts.baseDays || st.settings.payrollDays || 26;
    const hpd = opts.hoursPerDay || st.settings.hoursPerDay || 8;
    const rows = [];
    const emps = Array.from(st.employees.values()).sort((a, b) => a.matricule - b.matricule || String(a.id).localeCompare(String(b.id)));
    for (const e of emps) {
      if (opts.company !== null && opts.company !== undefined && (e.company || '') !== opts.company) continue;
      if (!e.hire || e.hire > toIso || (e.exit && e.exit < fromIso)) continue;
      const stillOn = Projection.contractActive(st.settings, e.contract) !== false;
      if (!opts.includeFormer && !stillOn && !e.exit) continue;
      const tot = { CP: 0, MAL: 0, ABS: 0, SSOL: 0, REC: 0, FTR: 0, FAM: 0, MAT: 0, PAT: 0 };
      let hours = 0;
      for (const a of st.absences.values()) {
        if (a.empId !== e.id || !Projection.isValid(a)) continue;
        const half = new Set(a.half || []);
        for (const d of a.dates) {
          if (d < fromIso || d > toIso) continue;
          const w = a.hours ? hpd ? (a.hours / hpd) : 0 : half.has(d) ? 0.5 : 1;
          if (a.hours) hours += a.hours;
          if (tot[a.type] != null) tot[a.type] += w;
        }
      }
      const hire = Dates.parse(e.hire);
      const exit = e.exit ? Dates.parse(e.exit) : null;
      const s0 = hire > from ? hire : from, s1 = exit && exit < to ? exit : to;
      const present = Math.min(base, monSat(s0, s1));
      // la récupération compense un férié travaillé : elle ne réduit pas les jours payés
      const out = tot.CP + tot.MAL + tot.ABS + tot.SSOL + tot.FAM + tot.MAT + tot.PAT;
      const worked = Math.max(0, Dates.round2(present - out));
      // solde de congés à la fin du mois
      let cumul = 0;
      try {
        const led = Projection.ledger(st, e.id, today);
        for (const l of led) if (l.date <= toIso) cumul = l.balance;
      } catch (err) { cumul = 0; }
      const man = st.payroll.get(e.id + '|' + y + '-' + String(m + 1).padStart(2, '0')) || {};
      const notes = [];
      if (tot.MAL) notes.push('Maladie ' + fmt(tot.MAL) + ' j');
      if (tot.REC) notes.push('Récup prise ' + fmt(tot.REC) + ' j');
      if (tot.FTR) notes.push('Férié travaillé ' + fmt(tot.FTR) + ' j (récup due)');
      if (tot.FAM) notes.push('Événement familial ' + fmt(tot.FAM) + ' j');
      if (tot.MAT) notes.push('Maternité ' + fmt(tot.MAT) + ' j');
      if (tot.PAT) notes.push('Paternité ' + fmt(tot.PAT) + ' j');
      if (tot.SSOL) notes.push('Sans solde ' + fmt(tot.SSOL) + ' j');
      if (hours) notes.push('Absence ' + fmt(hours) + ' h');
      if (hire > from) notes.push('Entrée le ' + Dates.fr(e.hire));
      if (exit && exit < to) notes.push('Sortie le ' + Dates.fr(e.exit));
      if (man.obs) notes.push(man.obs);
      const nm = splitName(e.name);
      rows.push({
        id: e.id, name: e.name, hire: e.hire, seniority: Dates.fullYears(hire, to), matricule: e.matricule, lastName: nm.last, firstName: nm.first, job: e.job || '',
        salaryNet: e.salaryNet != null && e.salaryNet !== '' ? Number(e.salaryNet) : '', bonusAttendance: e.bonusAttendance != null && e.bonusAttendance !== '' ? Number(e.bonusAttendance) : '', bonusPerf: e.bonusPerf != null && e.bonusPerf !== '' ? Number(e.bonusPerf) : '', blank: '',
        extra: man.extra != null ? man.extra : '', sunday: man.sunday != null ? man.sunday : '', saturday: man.saturday != null ? man.saturday : '', advance: man.advance != null ? man.advance : '',
        worked, cp: Dates.round2(tot.CP), absence: Dates.round2(tot.ABS + tot.SSOL), otherDeduction: man.otherDeduction != null ? man.otherDeduction : '', cumul: Dates.round2(cumul), obs: notes.join(' · '),
        company: e.company || ''
      });
    }
    const label = (opts.company === null || opts.company === undefined ? 'Toutes sociétés' : opts.company || 'Sans société');
    const header = [
      ['Navette de Paie ' + y], [label.toUpperCase()], [''], ['Période : ' + MONTHS[m] + ' ' + y], ['Édité le ' + Dates.fr(Dates.iso(today))], [''], ['']
    ];
    return { header, columns: COLUMNS, rows, label, month: m, year: y, base };
  }

  const fmt = n => String(Math.round(n * 100) / 100).replace('.', ',');
  const cellText = (k, v) => v === '' || v == null ? '' : k === 'hire' ? Dates.fr(v) : typeof v === 'number' ? fmt(v) : String(v);

  // Texte tabulé (collage direct dans Google Sheets) ou CSV (Excel français : « ; » et BOM)
  function toRows(nav) {
    return nav.header.concat([nav.columns.map(c => c[1])], nav.rows.map(r => nav.columns.map(([k]) => cellText(k, r[k]))));
  }
  function toTsv(nav) { return toRows(nav).map(r => r.join('\t')).join('\n'); }
  function toCsv(nav) {
    const q = v => /[;"\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : v;
    return '﻿' + toRows(nav).map(r => r.map(q).join(';')).join('\r\n');
  }

  return { COLUMNS, MANUAL, MONTHS, splitName, monSat, build, toRows, toTsv, toCsv, cellText };
});
