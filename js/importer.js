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
  const fmtDays = n => (Math.round(n * 100) / 100).toString().replace('.', ',') + ' j';
  // sources : { list, reliq, calendars:[{year, employees, holidays, ignored}] }
  function plan(sources, st, today) {
    const events = [];
    const rep = {
      newEmployees: [], changedEmployees: [], openings: [], addedAbsences: [], removedAbsences: [],
      conflicts: [], holidays: 0, warnings: [], ignored: { D: 0, other: {} }, profiles: [], history: [], staff: null
    };
    const list = sources.list;
    const calendars = (sources.calendars || []).slice().sort((a, b) => a.year - b.year);
    const staff = sources.staff && sources.staff.employees.length ? sources.staff : null;
    const people = list ? list.employees.slice() : [];
    if (!people.length && !(staff && staff.employees.some(e => e.matricule != null && e.hire))) throw new Error('Liste du personnel manquante : indiquez la feuille « Liste Personnel » ou la fiche des salariés (avec matricule et date d\'entrée)');
    const startYear = st.settings.startYear;

    // Fiche des salariés : rattachée à la liste par matricule, sinon par date d'entrée puis nom
    const links = new Map();
    if (staff) {
      for (const S of staff.employees) {
        let P = S.matricule != null ? people.find(p => p.matricule === S.matricule && !p.idOverride) : null;
        // Même matricule mais autre personne (deux sociétés numérotent chacune à partir de 1) : fiche distincte
        if (P && !Match.compatible(P.name, S.name)) {
          const slug = String(S.profile.company || 'x').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
          const oid = 'emp-' + slug + '-' + S.matricule;
          const known = st.employees.get(oid);
          if (known || S.hire) { P = people.find(p => p.idOverride === oid) || { matricule: S.matricule, name: S.name, hire: S.hire || (known && known.hire ? Dates.parse(known.hire) : null), fromStaff: true, idOverride: oid }; if (!people.includes(P)) people.push(P); }
          else { rep.warnings.push(S.name + ' : même matricule (' + S.matricule + ') qu\'un autre salarié mais sans date d\'entrée — ignoré'); continue; }
        }
        if (!P && S.matricule == null) P = Match.findMatch({ name: S.name, hire: S.hire }, people.filter(p => !links.has(p)));
        if (!P && S.matricule != null && S.hire) { P = { matricule: S.matricule, name: S.name, hire: S.hire, fromStaff: true }; people.push(P); }
        if (!P) { rep.warnings.push(S.name + ' : fiche salarié non rattachée (ni matricule trouvé, ni correspondance dans la liste) — ignorée'); continue; }
        if (links.has(P)) { // sources qui se complètent : la première l'emporte, la suivante comble les vides
          const first = links.get(P);
          first.profile = Object.assign({}, S.profile, first.profile);
          if (!first.exit && S.exit) first.exit = S.exit;
          if (!first.hire && S.hire) first.hire = S.hire;
          continue;
        }
        links.set(P, S);
      }
      people.sort((a, b) => a.matricule - b.matricule || String(a.idOverride || '').localeCompare(String(b.idOverride || '')));
      const act = { actifs: 0, sortis: 0, aPreciser: 0 };
      for (const S of staff.employees) {
        const c = Projection.contractActive(st.settings, S.profile.contract);
        const out = (S.exit && Dates.iso(S.exit) < Dates.iso(today));
        if (out || c === false) act.sortis++; else if (c === true || (c == null && !S.profile.contract)) act.actifs++; else act.aPreciser++;
      }
      rep.staff = { columns: staff.columns, unknownHeaders: staff.unknownHeaders, contracts: staff.contracts, counts: act, total: staff.employees.length };
    }

    // Jours fériés présents dans les calendriers
    const holidays = new Set(st.holidays.keys());
    for (const cal of calendars) {
      for (const h of cal.holidays) {
        if (!holidays.has(h)) { holidays.add(h); events.push({ type: 'holiday.set', entityId: h, data: { label: 'Férié (calendrier)', kind: 'import' } }); rep.holidays++; }
      }
      rep.ignored.D += cal.ignored ? cal.ignored.D : 0;
      if (cal.ignored && cal.ignored.other) for (const k in cal.ignored.other) rep.ignored.other[k] = (rep.ignored.other[k] || 0) + cal.ignored.other[k];
    }

    const skippedDeleted = [];
    for (const L of people) {
      const id = L.idOverride || 'emp-' + L.matricule;
      if (st.deleted.has(id)) { skippedDeleted.push(L.name); continue; }
      const hireIso = L.hire ? Dates.iso(L.hire) : null;
      const ex = st.employees.get(id);
      const S = links.get(L);
      const prof = S ? Object.assign({}, S.profile, S.exit ? { exit: Dates.iso(S.exit) } : {}) : {};
      if (!ex) {
        events.push({ type: 'employee.set', entityId: id, data: Object.assign({ matricule: L.matricule, name: L.name, hire: hireIso, source: 'import' }, prof) });
        rep.newEmployees.push(L.name);
      } else if (ex.name !== L.name || ex.hire !== hireIso) {
        if (ex.locked) rep.conflicts.push(L.name + ' : fiche modifiée dans le portail, la feuille diffère (nom/date d\'entrée) — conservée telle quelle');
        else {
          events.push({ type: 'employee.set', entityId: id, data: { name: L.name, hire: hireIso } });
          rep.changedEmployees.push(ex.name + (ex.name !== L.name ? ' → ' + L.name : '') + (ex.hire !== hireIso ? ' (entrée ' + Dates.fr(ex.hire) + ' → ' + Dates.fr(hireIso) + ')' : ''));
        }
      }
      if (ex && S) {
        const diff = {};
        for (const k in prof) if (ex[k] !== prof[k]) diff[k] = prof[k];
        const keys = Object.keys(diff);
        if (keys.length) {
          if (ex.profileLocked) rep.conflicts.push(L.name + ' : fiche modifiée dans le portail, la feuille diffère (' + keys.join(', ') + ') — conservée telle quelle');
          else { events.push({ type: 'employee.set', entityId: id, data: diff }); rep.profiles.push(L.name + ' : ' + keys.join(', ')); }
        }
      }
      const cur = { id, name: L.name, hire: L.hire };

      // Historique de la feuille de calcul brut (avant la première année suivie) : affiché tel quel
      if (sources.reliq) {
        const rq = Match.findMatch(cur, sources.reliq.employees);
        if (rq) {
          const hist = {}, ref = {};
          const years = new Set(Object.keys(rq.reliquats).concat(Object.keys(rq.taken)).map(Number));
          for (const y of years) {
            const e2 = {}; if (rq.reliquats[y] != null) e2.reliq = rq.reliquats[y]; if (rq.taken[y] != null) e2.pris = rq.taken[y];
            if (!Object.keys(e2).length) continue;
            if (y < startYear) hist[y] = e2; else ref[y] = e2; // ref : valeurs de la feuille, pour contrôler le calcul du portail
          }
          const same = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);
          const data = {};
          if (Object.keys(hist).length && !same(ex && ex.history, hist)) data.history = hist;
          if (Object.keys(ref).length && !same(ex && ex.sheetRef, ref)) data.sheetRef = ref;
          if (Object.keys(data).length) {
            events.push({ type: 'employee.set', entityId: id, data });
            if (data.history) rep.history.push(L.name + ' : ' + Object.keys(hist).sort().join(', '));
            else rep.profiles.push(L.name + ' : valeurs de contrôle de la feuille');
          }
        }
      }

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
        const hoursPerDay = st.settings.hoursPerDay || 8;
        // Synchronise un type d'absence : sheetMap = date → { w (poids du jour), hours }
        const syncType = (type, sheetMap) => {
          const sheetSet = new Set(sheetMap.keys());
          const present = new Set(), suppressed = new Set(), importAbs = [];
          for (const a of st.absences.values()) {
            if (a.empId !== id || a.type !== type) continue;
            if (Projection.isValid(a)) { a.dates.forEach(d => present.add(d)); if (a.source === 'import') importAbs.push(a); }
            else if (a.cancelled && a.source === 'import') a.dates.forEach(d => suppressed.add(d));
          }
          const label = Projection.TYPES[type].label.toLowerCase();
          const added = Array.from(sheetSet).filter(d => !present.has(d) && !suppressed.has(d)).sort();
          for (const d of sheetSet) if (suppressed.has(d)) rep.conflicts.push(L.name + ' : ' + label + ' du ' + Dates.fr(d) + ' annulé dans le portail mais présent dans la feuille — non ré-ajouté');
          // groupes de jours consécutifs de même nature (poids / heures) ; une absence en heures = une ligne par jour
          const groups = [];
          for (const d of added) {
            const m = sheetMap.get(d);
            const key = m.hours ? 'h' + m.hours + d : 'w' + m.w;
            const g = groups[groups.length - 1];
            if (g && g.key === key && !m.hours && Dates.iso(Dates.nextWorkday(Dates.parse(g.dates[g.dates.length - 1]), holidays)) === d) g.dates.push(d);
            else groups.push({ key, dates: [d], m });
          }
          for (const g of groups) {
            const start = g.dates[0], end = g.dates[g.dates.length - 1];
            const half = g.m.w === 0.5 ? g.dates.slice() : [];
            const days = g.m.hours ? Dates.round2(g.m.hours / hoursPerDay) : g.dates.length * (g.m.w === 0.5 ? 0.5 : 1);
            events.push({
              type: 'absence.set', entityId: 'abs-imp-' + id + (type === 'CP' ? '' : '-' + type) + '-' + start + (g.m.hours ? '-h' + g.m.hours : g.m.w === 0.5 ? '-d' : ''),
              data: Object.assign({ empId: id, type, start, end, dates: g.dates, half, days, status: 'valide', source: 'import', locked: false, note: 'Import calendrier ' + cal.year }, g.m.hours ? { hours: g.m.hours } : {})
            });
            rep.addedAbsences.push(L.name + ' : ' + Projection.TYPES[type].label + ' ' + Dates.fr(start) + (start !== end ? ' → ' + Dates.fr(end) : '') + ' (' + (g.m.hours ? g.m.hours + ' h' : fmtDays(days)) + ')');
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
        };
        const cpMap = new Map(sheetDates.map(d => [d, { w: 1 }]));
        syncType('CP', cpMap);
        for (const type of ['MAL', 'ABS', 'REC']) {
          const m = new Map();
          for (const [d, v] of (e.others && e.others[type]) || []) if (!hireIso || d >= hireIso) m.set(d, v);
          syncType(type, m);
        }
      }
    }

    if (skippedDeleted.length) rep.warnings.push('Fiche(s) supprimée(s) dans le portail, ignorée(s) à l\'import : ' + skippedDeleted.join(', '));
    const total = rep.newEmployees.length + rep.changedEmployees.length + rep.openings.length +
      rep.addedAbsences.length + rep.removedAbsences.length + rep.holidays + rep.profiles.length + rep.history.length;
    if (total) {
      events.push({
        type: 'import.run', entityId: 'import-' + Dates.iso(today), reason: 'Import des feuilles',
        data: {
          summary: rep.newEmployees.length + ' salarié(s) créé(s), ' + rep.changedEmployees.length + ' modifié(s), ' +
            rep.addedAbsences.length + ' absence(s) ajoutée(s), ' + rep.removedAbsences.length + ' retirée(s), ' + rep.holidays + ' férié(s), ' + rep.profiles.length + ' fiche(s) complétée(s), ' + rep.history.length + ' historique(s) de reliquats'
        }
      });
    }
    return { events, report: rep, changes: total };
  }

  return { plan, OPENING_AS_OF };
});
