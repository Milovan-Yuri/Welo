(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./dates'), require('./match'), require('./projection'));
  else root.Importer = factory(root.Dates, root.Match, root.Projection);
})(typeof self !== 'undefined' ? self : this, function (Dates, Match, Projection) {
  'use strict';

  const OPENING_AS_OF = '2022-12-31';

  // Calcule ce qu'un import changerait, sans rien écrire. Les feuilles sont une zone d'import :
  //  - une correction faite dans le portail (« verrouillée ») n'est jamais écrasée : elle est signalée ;
  //  - une absence annulée dans le portail n'est pas ré-ajoutée : elle est signalée ;
  //  - rejouer le même import ne produit aucun changement.
  // sources : { list, reliq, calendars:[{year, employees, holidays, ignored}] }
  function plan(sources, st, today) {
    const events = [];
    const rep = {
      newEmployees: [], changedEmployees: [], openings: [], addedAbsences: [], removedAbsences: [],
      conflicts: [], holidays: 0, warnings: [], ignored: { A: 0, D: 0 }
    };
    const list = sources.list;
    const calendars = (sources.calendars || []).slice().sort((a, b) => a.year - b.year);
    if (!list || !list.employees.length) throw new Error('Liste du personnel manquante : indiquez le fichier « Liste Personnel »');
    if (!calendars.length) throw new Error('Aucun calendrier de congés fourni');
    const startYear = st.settings.startYear;

    // Jours fériés présents dans les calendriers
    const holidays = new Set(st.holidays.keys());
    for (const cal of calendars) {
      for (const h of cal.holidays) {
        if (!holidays.has(h)) { holidays.add(h); events.push({ type: 'holiday.set', entityId: h, data: { label: 'Férié (calendrier)', kind: 'import' } }); rep.holidays++; }
      }
      rep.ignored.A += cal.ignored ? cal.ignored.A : 0;
      rep.ignored.D += cal.ignored ? cal.ignored.D : 0;
    }

    for (const L of list.employees) {
      const id = 'emp-' + L.matricule;
      const hireIso = L.hire ? Dates.iso(L.hire) : null;
      const ex = st.employees.get(id);
      if (!ex) {
        events.push({ type: 'employee.set', entityId: id, data: { matricule: L.matricule, name: L.name, hire: hireIso, source: 'import' } });
        rep.newEmployees.push(L.name);
      } else if (ex.name !== L.name || ex.hire !== hireIso) {
        if (ex.locked) rep.conflicts.push(L.name + ' : fiche modifiée dans le portail, la feuille diffère (nom/date d\'entrée) — conservée telle quelle');
        else {
          events.push({ type: 'employee.set', entityId: id, data: { name: L.name, hire: hireIso } });
          rep.changedEmployees.push(ex.name + (ex.name !== L.name ? ' → ' + L.name : '') + (ex.hire !== hireIso ? ' (entrée ' + Dates.fr(ex.hire) + ' → ' + Dates.fr(hireIso) + ')' : ''));
        }
      }
      const cur = { id, name: L.name, hire: L.hire };

      // Reliquat de départ (entrés avant la première année suivie)
      if (L.hire && hireIso < startYear + '-01-01') {
        const rq = sources.reliq ? Match.findMatch(cur, sources.reliq.employees) : null;
        const days = rq ? rq.reliquats[startYear - 1] : null;
        const op = st.openings.get(id);
        if (days == null) {
          if (!op) rep.warnings.push(L.name + ' : reliquat au 31/12/' + (startYear - 1) + ' introuvable dans la feuille de calcul brut');
        } else if (!op) {
          events.push({ type: 'opening.set', entityId: id, data: { asOf: OPENING_AS_OF, days, source: 'import' } });
          rep.openings.push(L.name + ' : ' + days + ' j');
        } else if (op.days !== days) {
          if (op.source === 'import') {
            events.push({ type: 'opening.set', entityId: id, data: { asOf: OPENING_AS_OF, days, source: 'import' } });
            rep.openings.push(L.name + ' : ' + op.days + ' → ' + days + ' j');
          } else rep.conflicts.push(L.name + ' : reliquat de départ corrigé dans le portail (' + op.days + ' j), la feuille indique ' + days + ' j — conservé');
        }
      }

      // Congés : jours « C » du calendrier, lundi-vendredi, à partir de la date d'entrée
      for (const cal of calendars) {
        const e = Match.findMatch(cur, cal.employees);
        if (!e) {
          if (hireIso && +hireIso.slice(0, 4) <= cal.year) rep.warnings.push(L.name + ' : absent du calendrier ' + cal.year);
          continue;
        }
        const yStr = String(cal.year);
        let sheetDates = e.cDates;
        if (hireIso) {
          const before = sheetDates.filter(d => d < hireIso).length;
          if (before) rep.warnings.push(L.name + ' : ' + before + ' « C » avant la date d\'entrée en ' + cal.year + ' (ignorés)');
          sheetDates = sheetDates.filter(d => d >= hireIso);
        }
        if (e.weekendC) rep.warnings.push(L.name + ' : ' + e.weekendC + ' « C » posé(s) un week-end en ' + cal.year + ' (non décomptés)');
        if (e.nb != null && Math.abs(e.nb - e.cTotalRaw) > 0.01) rep.warnings.push(L.name + ' : colonne « NB congés pris » ' + cal.year + ' = ' + e.nb + ' ≠ ' + e.cTotalRaw + ' « C » comptés');
        const sheetSet = new Set(sheetDates);

        const present = new Set();
        const suppressed = new Set();
        const importAbs = [];
        for (const a of st.absences.values()) {
          if (a.empId !== id || a.type !== 'CP') continue;
          if (Projection.isValid(a)) { a.dates.forEach(d => present.add(d)); if (a.source === 'import') importAbs.push(a); }
          else if (a.cancelled && a.source === 'import') a.dates.forEach(d => suppressed.add(d));
        }

        const added = sheetDates.filter(d => !present.has(d) && !suppressed.has(d));
        for (const d of sheetDates) if (suppressed.has(d)) rep.conflicts.push(L.name + ' : congé du ' + Dates.fr(d) + ' annulé dans le portail mais présent dans la feuille — non ré-ajouté');
        for (const run of Dates.runs(added, holidays)) {
          const start = run[0], end = run[run.length - 1];
          events.push({
            type: 'absence.set', entityId: 'abs-imp-' + id + '-' + start,
            data: { empId: id, type: 'CP', start, end, dates: run, half: [], days: run.length, status: 'valide', source: 'import', locked: false, note: 'Import calendrier ' + cal.year }
          });
          rep.addedAbsences.push(L.name + ' : ' + Dates.fr(start) + (start !== end ? ' → ' + Dates.fr(end) : '') + ' (' + run.length + ' j)');
        }

        // Jours retirés de la feuille depuis le dernier import (absences importées uniquement)
        for (const a of importAbs) {
          const gone = a.dates.filter(d => d.slice(0, 4) === yStr && !sheetSet.has(d));
          if (!gone.length) continue;
          if (a.locked) {
            rep.conflicts.push(L.name + ' : ' + gone.length + ' jour(s) du ' + Dates.fr(a.start) + ' absents de la feuille mais absence modifiée dans le portail — conservée');
            continue;
          }
          const keep = a.dates.filter(d => !gone.includes(d));
          const half = (a.half || []).filter(d => keep.includes(d));
          const data = keep.length
            ? { dates: keep, start: keep[0], end: keep[keep.length - 1], days: keep.length - half.length / 2, half }
            : { dates: [], days: 0, status: 'annule', removedBy: 'import' };
          events.push({ type: 'absence.set', entityId: a.id, data });
          rep.removedAbsences.push(L.name + ' : ' + gone.length + ' jour(s) retiré(s) (' + Dates.fr(gone[0]) + (gone.length > 1 ? '…' : '') + ')');
        }
      }
    }

    const total = rep.newEmployees.length + rep.changedEmployees.length + rep.openings.length +
      rep.addedAbsences.length + rep.removedAbsences.length + rep.holidays;
    if (total) {
      events.push({
        type: 'import.run', entityId: 'import-' + Dates.iso(today), reason: 'Import des feuilles',
        data: {
          summary: rep.newEmployees.length + ' salarié(s) créé(s), ' + rep.changedEmployees.length + ' modifié(s), ' +
            rep.addedAbsences.length + ' absence(s) ajoutée(s), ' + rep.removedAbsences.length + ' retirée(s), ' + rep.holidays + ' férié(s)'
        }
      });
    }
    return { events, report: rep, changes: total };
  }

  return { plan, OPENING_AS_OF };
});
