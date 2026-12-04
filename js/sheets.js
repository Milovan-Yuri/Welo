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
  // C = congé (compté si lundi-vendredi), F = férié, AM = absence maladie, A = absence, R = récupération,
  // 0.5 / A5 = demi-journée d'absence, « 2h » = absence de 2 heures ; D (démission) est ignoré.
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
    const ignored = { D: 0, other: {} };
    const employees = [];
    for (let i = dateRow + 1; i < rows.length; i++) {
      const r = rows[i];
      const name = String(r[0] || '').trim();
      if (!name || Dates.parse(name) || /^total/i.test(name)) continue;
      const emp = { name, hire: Dates.parse(r[1]), cDates: [], cTotalRaw: 0, weekendC: 0, nb: null, others: { MAL: new Map(), ABS: new Map(), REC: new Map() } };
      for (const c of dateCols) {
        const v = String(r[c.j] == null ? '' : r[c.j]).trim().toUpperCase().replace(/\s+/g, '');
        if (v === 'F') holidays.add(c.iso);
        else if (v === 'C') {
          emp.cTotalRaw++;
          if (c.work) emp.cDates.push(c.iso); else emp.weekendC++;
        } else if (v === 'AM') emp.others.MAL.set(c.iso, { w: 1 });
        else if (v === 'A') emp.others.ABS.set(c.iso, { w: 1 });
        else if (v === 'R') emp.others.REC.set(c.iso, { w: 1 });
        else if (/^(0[.,]5|A\.?0?[.,]?5)$/.test(v)) emp.others.ABS.set(c.iso, { w: 0.5 });
        else if (/^\d+([.,]\d+)?H$/.test(v)) { const hrs = parseFloat(v.replace(',', '.')); if (hrs > 0) emp.others.ABS.set(c.iso, { w: 0, hours: hrs }); }
        else if (v === 'D') ignored.D++;
        else if (v) ignored.other[v] = (ignored.other[v] || 0) + 1;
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


  // Fiche des salariés : l'en-tête est reconnu par mots-clés, l'ordre des colonnes n'a pas d'importance.
  const STAFF_FIELDS = [
    ['company', /^(societe|entreprise|employeur)/, 'Société'],
    ['matricule', /^(matricule|mat\b|n° ?mat)/, 'Matricule'],
    ['prenom', /^prenoms?$/, 'Prénom'],
    ['nom', /^nom$/, 'Nom'],
    ['name', /^(employe|nom (et|&) prenom|prenom (et|&) nom|nom complet|salarie|collaborateur)/, 'Nom complet'],
    ['companyEntry', /date.*(entree|embauche).*(societe|entreprise|actuelle|transfert)|(entree|embauche).*(societe|transfert)/, 'Entrée dans la société'],
    ['hire', /date.*(entree|embauche|recrutement)/, 'Date d\'entrée'],
    ['exit', /date.*(sortie|depart)/, 'Date de sortie'],
    ['contractEnd', /date.*fin/, 'Fin de contrat'],
    ['contract', /^(type.*contrat|contrat|statut contrat)/, 'Contrat'],
    ['job', /^(poste|fonction|qualification|emploi|intitule)/, 'Poste'],
    ['dept', /^(service|departement|secteur)/, 'Service'],
    ['category', /^(statut|categorie|collège|college)/, 'Catégorie'],
    ['emergencyPhone', /urgence.*(tel|phone|gsm|portable|mobile|numero)/, 'Urgence : téléphone'],
    ['emergencyName', /(urgence|personne a prevenir|a prevenir)/, 'Urgence : nom'],
    ['cin', /(^cin\b|carte nationale|n° ?cin)/, 'CIN'],
    ['cnss', /(cnss|immatriculation)/, 'N° CNSS'],
    ['birth', /naissance/, 'Date de naissance'],
    ['nationality', /nationalit/, 'Nationalité'],
    ['family', /(situation.*(famil|matrimon)|etat civil|marie|famil)/, 'Situation familiale'],
    ['children', /enfant/, 'Enfants'],
    ['phone', /(^tel|telephone|gsm|portable|mobile)/, 'Téléphone'],
    ['email', /(mail|courriel)/, 'E-mail'],
    ['address', /adresse/, 'Adresse']
  ];

  function parseStaffRows(rows) {
    let hdr = -1, map = null;
    for (let i = 0; i < Math.min(rows.length, 25) && hdr < 0; i++) {
      const m = {};
      rows[i].forEach((c, j) => {
        const p = plain(c);
        if (!p) return;
        for (const [f, re] of STAFF_FIELDS) if (!(f in m) && re.test(p)) { m[f] = j; break; }
      });
      const hasName = 'name' in m || ('nom' in m) || ('prenom' in m);
      if (hasName && Object.keys(m).length >= 3) { hdr = i; map = m; }
    }
    if (hdr < 0) throw new Error('En-têtes de la fiche salariés introuvables (il faut au moins un nom et deux autres colonnes reconnues)');
    const known = new Set(Object.values(map));
    const unknownHeaders = rows[hdr].map((c, j) => [String(c || '').trim(), j]).filter(([c, j]) => c && !known.has(j)).map(([c]) => c);
    const cell = (r, f) => (f in map ? String(r[map[f]] == null ? '' : r[map[f]]).trim() : '');
    const employees = [];
    const contracts = {};
    for (let i = hdr + 1; i < rows.length; i++) {
      const r = rows[i];
      let name = cell(r, 'name');
      if (!name) name = [cell(r, 'prenom'), cell(r, 'nom')].filter(Boolean).join(' ');
      if (!name) continue;
      const mat = 'matricule' in map ? parseNum(r[map.matricule]) : null;
      const hire = Dates.parse(cell(r, 'hire'));
      const exit = Dates.parse(cell(r, 'exit'));
      const profile = {};
      for (const f of ['company', 'emergencyName', 'emergencyPhone', 'contract', 'job', 'dept', 'category', 'cin', 'cnss', 'nationality', 'family', 'phone', 'email', 'address']) {
        const v = cell(r, f); if (v) profile[f] = v;
      }
      const birth = Dates.parse(cell(r, 'birth')); if (birth) profile.birth = Dates.iso(birth);
      const cend = Dates.parse(cell(r, 'contractEnd')); if (cend) profile.contractEnd = Dates.iso(cend);
      const cent = Dates.parse(cell(r, 'companyEntry')); if (cent) profile.companyEntry = Dates.iso(cent);
      const ch = cell(r, 'children'); if (ch !== '') { const n = parseNum(ch); if (n != null) profile.children = n; }
      employees.push({ matricule: mat, name, hire, exit, profile });
      const c = profile.contract || '(vide)';
      contracts[c] = (contracts[c] || 0) + 1;
    }
    const columns = {};
    STAFF_FIELDS.forEach(([f, , label]) => { if (f in map) columns[f] = { label, header: String(rows[hdr][map[f]]).trim() }; });
    return { employees, contracts, columns, unknownHeaders };
  }

  // Reconnaît le rôle d'un fichier CSV (liste, reliquats ou calendrier d'une année)
  function detect(rows) {
    try { const st = parseStaffRows(rows); if ('contract' in st.columns) return { role: 'staff', data: st }; } catch (e) { /* suite */ }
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
    parseNum, parseCalendarRows, parseReliquatsRows, parseListeRows, parseStaffRows, STAFF_FIELDS, detect, fetchRowsViaApi,
    parseCalendar: fromCsv(parseCalendarRows), parseReliquats: fromCsv(parseReliquatsRows), parseListe: fromCsv(parseListeRows)
  };
});
