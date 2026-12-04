(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./csv'), require('./dates'));
  else root.Sheets = factory(root.Csv, root.Dates);
})(typeof self !== 'undefined' ? self : this, function (Csv, Dates) {
  'use strict';

  function plain(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  }
  function parseNum(s) {
    if (s == null) return null;
    const t = String(s).replace(/[\s ]/g, '').replace(',', '.');
    if (t === '') return null;
    const n = parseFloat(t);
    return Number.isNaN(n) ? null : n;
  }

  // Calendrier annuel : une ligne par salarié (col. A nom, col. B embauche), une colonne par jour.
  // C = congé (compté si lundi-vendredi), F = férié ; A (absence) et D (démission) sont comptés à part, ignorés.
  function parseCalendarRows(rows) {
    let dateRow = -1;
    for (let i = 0; i < Math.min(rows.length, 15); i++) {
      let n = 0;
      for (let j = 1; j < rows[i].length; j++) if (Dates.parse(rows[i][j])) n++;
      if (n >= 20) { dateRow = i; break; }
    }
    if (dateRow < 0) throw new Error('Ligne des dates introuvable');
    const dateCols = [];
    for (let j = 1; j < rows[dateRow].length; j++) {
      const d = Dates.parse(rows[dateRow][j]);
      if (d) dateCols.push({ j, iso: Dates.iso(d), work: Dates.isWorkday(d) });
    }
    const year = +dateCols[0].iso.slice(0, 4);
    let nbCol = -1;
    for (let i = 0; i <= dateRow && nbCol < 0; i++) {
      rows[i].forEach((c, j) => { if (nbCol < 0 && /^nb\s*(de\s*)?cong/.test(plain(c))) nbCol = j; });
    }
    const holidays = new Set();
    const ignored = { A: 0, D: 0 };
    const employees = [];
    for (let i = dateRow + 1; i < rows.length; i++) {
      const r = rows[i];
      const name = String(r[0] || '').trim();
      if (!name || Dates.parse(name) || /^total/i.test(name)) continue;
      const emp = { name, hire: Dates.parse(r[1]), cDates: [], cTotalRaw: 0, weekendC: 0, nb: null };
      for (const c of dateCols) {
        const v = String(r[c.j] || '').trim().toUpperCase();
        if (v === 'F') holidays.add(c.iso);
        else if (v === 'C') {
          emp.cTotalRaw++;
          if (c.work) emp.cDates.push(c.iso); else emp.weekendC++;
        } else if (v === 'A' || v === 'D') ignored[v]++;
      }
      if (nbCol >= 0) emp.nb = parseNum(r[nbCol]);
      employees.push(emp);
    }
    return { year, employees, holidays, nbCol, ignored };
  }

  // Feuille de calcul brut : colonnes « Reliquat AAAA » et « AAAA » (jours pris).
  function parseReliquatsRows(rows) {
    let hdr = -1;
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].filter(c => /^reliquat\s*20\d\d$/.test(plain(c))).length >= 3) { hdr = i; break; }
    }
    if (hdr < 0) throw new Error('En-têtes « Reliquat AAAA » introuvables');
    const reliqCols = {}, takenCols = {};
    rows[hdr].forEach((c, j) => {
      const p = plain(c);
      let m = p.match(/^reliquat\s*(20\d\d)$/);
      if (m) reliqCols[+m[1]] = j;
      else if ((m = p.match(/^(20\d\d)$/))) takenCols[+m[1]] = j;
    });
    const employees = [];
    for (let i = hdr + 1; i < rows.length; i++) {
      const r = rows[i];
      let dIdx = -1;
      for (let j = 0; j < Math.min(4, r.length); j++) if (Dates.parse(r[j])) { dIdx = j; break; }
      if (dIdx < 1) continue;
      let name = '';
      for (let j = 0; j < dIdx; j++) {
        const t = String(r[j] || '').trim();
        if (t && parseNum(t) == null) { name = t; break; }
      }
      if (!name) continue;
      const reliquats = {}, taken = {};
      for (const y in reliqCols) { const v = parseNum(r[reliqCols[y]]); if (v != null) reliquats[y] = v; }
      for (const y in takenCols) { const v = parseNum(r[takenCols[y]]); if (v != null) taken[y] = v; }
      employees.push({ name, hire: Dates.parse(r[dIdx]), reliquats, taken });
    }
    return { employees };
  }

  // Onglet « Liste Personnel » : Matricule | Employé | Date d'entrée | Ancienneté
  function parseListeRows(rows) {
    let hdr = -1, cM = -1, cN = -1, cD = -1;
    for (let i = 0; i < Math.min(rows.length, 20) && hdr < 0; i++) {
      rows[i].forEach((c, j) => {
        const p = plain(c);
        if (/^matricule/.test(p)) cM = j;
        else if (/^(employe|nom|salarie)/.test(p)) cN = j;
        else if (/date.*entree/.test(p)) cD = j;
      });
      if (cM >= 0 && cN >= 0 && cD >= 0) hdr = i; else { cM = cN = cD = -1; }
    }
    if (hdr < 0) throw new Error('En-têtes « Matricule / Employé / Date d\'entrée » introuvables');
    const employees = [];
    for (let i = hdr + 1; i < rows.length; i++) {
      const r = rows[i];
      const mat = parseNum(r[cM]);
      const name = String(r[cN] || '').trim();
      if (mat == null || !name) continue;
      employees.push({ matricule: mat, name, hire: Dates.parse(r[cD]) });
    }
    employees.sort((a, b) => a.matricule - b.matricule);
    return { employees };
  }

  // Reconnaît le rôle d'un fichier CSV (liste, reliquats ou calendrier d'une année)
  function detect(rows) {
    try { return { role: 'list', data: parseListeRows(rows) }; } catch (e) { /* suite */ }
    try { return { role: 'reliq', data: parseReliquatsRows(rows) }; } catch (e) { /* suite */ }
    try { const c = parseCalendarRows(rows); return { role: 'calendar', year: c.year, data: c }; } catch (e) { /* suite */ }
    return { role: 'unknown' };
  }

  const fromCsv = fn => text => fn(Csv.parse(text));

  // Lecture via l'API Google Sheets (nécessite un jeton OAuth : portée spreadsheets.readonly).
  // Renvoie les lignes de l'onglet identifié par son gid.
  async function fetchRowsViaApi(getToken, sheetId, gid) {
    const token = await getToken();
    const h = { Authorization: 'Bearer ' + token };
    const metaR = await fetch('https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(sheetId) + '?fields=sheets.properties(sheetId,title)', { headers: h });
    if (!metaR.ok) throw new Error('Google Sheets ' + metaR.status + ' (classeur ' + sheetId.slice(0, 6) + '…)');
    const meta = await metaR.json();
    const tab = (meta.sheets || []).find(s => String(s.properties.sheetId) === String(gid));
    if (!tab) throw new Error('Onglet gid ' + gid + ' introuvable');
    const range = encodeURIComponent("'" + tab.properties.title.replace(/'/g, "''") + "'");
    const r = await fetch('https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(sheetId) + '/values/' + range + '?valueRenderOption=FORMATTED_VALUE', { headers: h });
    if (!r.ok) throw new Error('Google Sheets ' + r.status + ' (onglet ' + tab.properties.title + ')');
    return (await r.json()).values || [];
  }

  return {
    parseNum, parseCalendarRows, parseReliquatsRows, parseListeRows, detect, fetchRowsViaApi,
    parseCalendar: fromCsv(parseCalendarRows), parseReliquats: fromCsv(parseReliquatsRows), parseListe: fromCsv(parseListeRows)
  };
});
