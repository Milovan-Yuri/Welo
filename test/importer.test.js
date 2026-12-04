const assert = require('assert');
const Dates = require('../js/dates');
const Sheets = require('../js/sheets');
const Importer = require('../js/importer');
const P = require('../js/projection');
const { Store, MemoryPersistence } = require('../js/store');

let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log('ok  -', name); };
const TODAY = Dates.utc(2026, 10, 18);

// --- Données synthétiques au format de vos feuilles (noms volontairement différents d'un onglet à l'autre)
const LISTE = [
  'Matricule,Employé,Date d\'entrée,Ancienneté',
  '1,Abdelhamid BOUNNA,09/12/2013,12', '8,Ikram SKIRI,20/04/2015,11', '24,Zakariaa AMAD,05/02/2024,2',
  '31,Badr SINNI,07/04/2026,0', '34,Salma Ait Nassir,19/11/2026,#NUM!'
].join('\n');
const HDR = ['', '', '', 'Nbre', 'Reliquat 2018', '2019', 'Reliquat 2019', '2020', 'Reliquat 2020', '2021', 'Reliquat 2021', '2022', 'Reliquat 2022', '2023', 'Reliquat 2023'].join(',');
const RELIQ = '\n\n\n' + HDR + '\n' + [
  ['', 'HAMID BOUNNA', '09/12/2013', '"19,5"', '26', '26', '"19,5"', '16', '"21,5"', '9', '32', '19', '"32,5"', '18', '34'].join(','),
  ['', 'IKRAME SKIRI', '20/04/2015', '18', '5', '5', '5', '5', '5', '0', '12', '10', '"12,5"', '5', '27'].join(',')
].join('\n');

function cal(year, rows) {
  const days = [];
  for (let t = Date.UTC(year, 0, 1); t <= Date.UTC(year, 11, 31); t += 86400000) {
    const d = new Date(t);
    days.push(String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + year);
  }
  const L = [['NOM', 'DATE EMBAUCHE', ...days.map(() => '')].join(','), ['17/11/2026', '', ...days.map(() => '')].join(','), ['', '', ...days].join(',')];
  for (const [name, hire, marks] of rows) L.push([name, hire, ...days.map(d => marks[d] || '')].join(','));
  return L.join('\n');
}
const mk = (y, m, d, k, code) => { const o = {}; for (let i = 0; i < k; i++) o[String(d + i).padStart(2, '0') + '/' + String(m).padStart(2, '0') + '/' + y] = code || 'C'; return o; };

const CSV = {
  c2025: cal(2025, [['HAMID BOUNNA', '09/12/2013', Object.assign(mk(2025, 3, 3, 5), { '14/04/2025': 'A', '01/01/2025': 'F', '12/04/2025': 'C' })], ['IKRAME SKIRI', '20/04/2015', mk(2025, 7, 7, 5)]]),
  c2026: cal(2026, [['HAMID BOUNNA', '09/12/2013', mk(2026, 3, 2, 3)], ['IKRAME SKIRI', '20/04/2015', {}], ['Badr Sinni', '', Object.assign(mk(2026, 2, 2, 2), mk(2026, 6, 1, 2))]])
};

const sources = () => ({
  list: Sheets.parseListe(LISTE), reliq: Sheets.parseReliquats(RELIQ),
  calendars: [Sheets.parseCalendar(CSV.c2025), Sheets.parseCalendar(CSV.c2026)]
});
const fresh = async () => Store.open(new MemoryPersistence());
const apply = (store, p) => store.appendMany(p.events);

(async () => {
  await t('détection automatique du rôle de chaque fichier', async () => {
    const Csv = require('../js/csv');
    assert.strictEqual(Sheets.detect(Csv.parse(LISTE)).role, 'list');
    assert.strictEqual(Sheets.detect(Csv.parse(RELIQ)).role, 'reliq');
    const c = Sheets.detect(Csv.parse(CSV.c2025));
    assert.deepStrictEqual([c.role, c.year], ['calendar', 2025]);
    assert.strictEqual(Sheets.detect(Csv.parse('a,b\n1,2')).role, 'unknown');
  });

  await t('premier import : salariés, reliquats de départ, congés lundi-vendredi, fériés', async () => {
    const s = await fresh();
    const p = Importer.plan(sources(), s.state(), TODAY);
    apply(s, p);
    const st = s.state();
    assert.strictEqual(st.employees.size, 5);
    assert.strictEqual(st.employees.get('emp-1').name, 'Abdelhamid BOUNNA'); // nom de la liste
    assert.strictEqual(st.openings.get('emp-1').days, 32.5);
    assert.strictEqual(st.openings.get('emp-8').days, 12.5);
    assert.ok(!st.openings.has('emp-31')); // Badr : entré en 2026, pas de reliquat
    // Hamid 2025 : 5 C en semaine (3-7 mars) ; le C du samedi 12/04 n'est pas compté
    const r25 = P.yearRows(st, 'emp-1', TODAY).rows.find(r => r.year === 2025);
    assert.strictEqual(r25.pris, 5);
    assert.ok(p.report.warnings.some(w => /week-end/.test(w)));
    assert.deepStrictEqual(p.report.ignored, { D: 0, other: {} });
    assert.ok(Array.from(st.absences.values()).some(a => a.type === 'ABS' && a.source === 'import'), 'le « A » du calendrier devient une absence');
    assert.ok(st.holidays.has('2025-01-01'));
  });

  await t('Badr : entré en 2026, rien avant ; Salma : pas encore entrée', async () => {
    const s = await fresh();
    apply(s, Importer.plan(sources(), s.state(), TODAY));
    const b = P.yearRows(s.state(), 'emp-31', TODAY);
    assert.deepStrictEqual(b.rows.slice(0, 3).map(r => r.started), [false, false, false]);
    assert.strictEqual(b.current.pris, 2); // les 2 « C » de février précèdent son entrée (07/04) : ignorés
    const p = Importer.plan(sources(), P.reduce([]), TODAY);
    assert.ok(p.report.warnings.some(w => /Badr/.test(w) && /avant la date d'entrée/.test(w)));
    const salma = P.yearRows(s.state(), 'emp-34', TODAY).current;
    assert.strictEqual(salma.acquis, 0); // novembre 2026 : entrée le 19/11, après aujourd'hui (18/11) → mois pas encore compté
  });

  await t('rejouer le même import ne change rien (idempotent)', async () => {
    const s = await fresh();
    apply(s, Importer.plan(sources(), s.state(), TODAY));
    const again = Importer.plan(sources(), s.state(), TODAY);
    assert.strictEqual(again.changes, 0);
    assert.strictEqual(again.events.length, 0);
  });

  await t('nouveau congé dans la feuille : seul le nouveau est ajouté', async () => {
    const s = await fresh();
    apply(s, Importer.plan(sources(), s.state(), TODAY));
    const src = sources();
    src.calendars[1] = Sheets.parseCalendar(cal(2026, [['HAMID BOUNNA', '09/12/2013', Object.assign(mk(2026, 3, 2, 3), mk(2026, 9, 7, 2))], ['IKRAME SKIRI', '20/04/2015', {}], ['Badr Sinni', '', Object.assign(mk(2026, 2, 2, 2), mk(2026, 6, 1, 2))]]));
    const p = Importer.plan(src, s.state(), TODAY);
    assert.strictEqual(p.report.addedAbsences.length, 1);
    assert.ok(/Hamid|HAMID|BOUNNA/i.test(p.report.addedAbsences[0]));
  });

  await t('congé retiré de la feuille : retiré du portail s\'il n\'a pas été corrigé à la main', async () => {
    const s = await fresh();
    apply(s, Importer.plan(sources(), s.state(), TODAY));
    const src = sources();
    src.calendars[0] = Sheets.parseCalendar(cal(2025, [['HAMID BOUNNA', '09/12/2013', {}], ['IKRAME SKIRI', '20/04/2015', mk(2025, 7, 7, 5)]]));
    const p = Importer.plan(src, s.state(), TODAY);
    assert.strictEqual(p.report.removedAbsences.length, 2); // le congé et le « A » (absence) de la feuille d'origine
    apply(s, p);
    assert.strictEqual(P.yearRows(s.state(), 'emp-1', TODAY).rows.find(r => r.year === 2025).pris, 0);
  });

  await t('correction manuelle protégée : un import ne l\'écrase pas, il la signale', async () => {
    const s = await fresh();
    apply(s, Importer.plan(sources(), s.state(), TODAY));
    // L'utilisateur corrige à la main le reliquat de départ et modifie une absence importée
    s.append('opening.set', 'emp-1', { asOf: '2022-12-31', days: 30, source: 'manual' }, 'Correction suite à vérification');
    const absId = Array.from(s.state().absences.values()).find(a => a.empId === 'emp-1' && a.start === '2025-03-03').id;
    s.append('absence.set', absId, { locked: true, note: 'Corrigé : 4 jours' }, 'Erreur de saisie');
    const src = sources();
    src.calendars[0] = Sheets.parseCalendar(cal(2025, [['HAMID BOUNNA', '09/12/2013', {}], ['IKRAME SKIRI', '20/04/2015', mk(2025, 7, 7, 5)]]));
    const p = Importer.plan(src, s.state(), TODAY);
    assert.ok(p.report.conflicts.some(c => /reliquat de départ corrigé/.test(c)));
    assert.ok(p.report.conflicts.some(c => /modifiée dans le portail/.test(c)));
    assert.strictEqual(p.report.removedAbsences.length, 1); // seul le « A » non corrigé est retiré ; le congé corrigé est conservé
    apply(s, p);
    assert.strictEqual(s.state().openings.get('emp-1').days, 30);
    assert.strictEqual(s.state().absences.get(absId).status, 'valide');
  });

  await t('absence annulée dans le portail : pas ré-ajoutée par un import', async () => {
    const s = await fresh();
    apply(s, Importer.plan(sources(), s.state(), TODAY));
    const abs = Array.from(s.state().absences.values()).find(a => a.empId === 'emp-8' && a.start === '2025-07-07');
    s.append('absence.cancel', abs.id, {}, 'Congé annulé par le salarié');
    const p = Importer.plan(sources(), s.state(), TODAY);
    assert.strictEqual(p.report.addedAbsences.length, 0);
    assert.ok(p.report.conflicts.some(c => /annulé dans le portail/.test(c)));
  });

  await t('liste modifiée (nouveau nom) : mise à jour sauf fiche verrouillée', async () => {
    const s = await fresh();
    apply(s, Importer.plan(sources(), s.state(), TODAY));
    const src = sources();
    src.list = Sheets.parseListe(LISTE.replace('Ikram SKIRI', 'Ikrame SKIRI'));
    let p = Importer.plan(src, s.state(), TODAY);
    assert.strictEqual(p.report.changedEmployees.length, 1);
    s.append('employee.set', 'emp-8', { name: 'Ikrame Skiri (corrigé)', locked: true });
    p = Importer.plan(src, s.state(), TODAY);
    assert.strictEqual(p.report.changedEmployees.length, 0);
    assert.ok(p.report.conflicts.some(c => /fiche modifiée/.test(c)));
  });

  await t('fiche salariés : profil rattaché par matricule, contrat actif/sorti, correction manuelle protégée, rejeu sans changement', async () => {
    const s = await fresh();
    const staff = Sheets.parseStaffRows(require('../js/csv').parse([
      'Matricule,Nom,Prénom,Date d\'entrée,Contrat,CIN,N° CNSS,Situation familiale,Nombre d\'enfants,Date de sortie',
      '1,BOUNNA,Abdelhamid,09/12/2013,CDI,AB1,111,Marié,2,',
      '24,AMAD,Zakariaa,05/02/2024,CDD,CD2,222,Célibataire,0,',
      '31,SINNI,Badr,07/04/2026,Démission,,,,,30/09/2026',
      '99,INCONNU,Paul,01/01/2020,CDI,,,,,'
    ].join('\n')));
    const src = Object.assign(sources(), { staff });
    const p = Importer.plan(src, s.state(), TODAY);
    assert.ok(p.report.staff.counts.sortis >= 1);
    s.appendMany(p.events);
    const st = s.state();
    assert.strictEqual(st.employees.get('emp-1').cin, 'AB1');
    assert.strictEqual(st.employees.get('emp-1').children, 2);
    assert.strictEqual(st.employees.get('emp-31').exit, '2026-09-30');
    assert.ok(st.employees.has('emp-99'), 'ligne de la fiche absente de la liste : créée (matricule + entrée présents)');
    assert.strictEqual(P.isActive(st.employees.get('emp-1'), st.settings, '2026-11-18'), true);
    assert.strictEqual(P.isActive(st.employees.get('emp-31'), st.settings, '2026-11-18'), false);
    assert.strictEqual(Importer.plan(src, s.state(), TODAY).changes, 0);
    s.append('employee.set', 'emp-1', { cin: 'ZZ9', profileLocked: true });
    const p2 = Importer.plan(src, s.state(), TODAY);
    assert.strictEqual(p2.changes, 0);
    assert.ok(p2.report.conflicts.some(c => /cin/.test(c)));
  });

  await t('historique des reliquats avant 2023 conservé ; rejeu sans changement', async () => {
    const s = await fresh();
    const src = sources();
    const p = Importer.plan(src, s.state(), TODAY);
    s.appendMany(p.events);
    const h = s.state().employees.get('emp-1').history;
    assert.ok(h && h[2019] && h[2019].reliq === 19.5 && h[2022].reliq === 32.5, JSON.stringify(h));
    assert.strictEqual(Importer.plan(src, s.state(), TODAY).changes, 0);
  });

  await t('même matricule dans deux sociétés : fiche distincte, la première n\'est pas écrasée', async () => {
    const s = await fresh();
    s.appendMany(Importer.plan(sources(), s.state(), TODAY).events);
    const staff = Sheets.parseStaffRows(require('../js/csv').parse([
      'Société,Matricule,Nom,Date d\'entrée,Contrat,CIN',
      'Horeca Export,1,BOUNNA Abdelhamid,,CDI,AB1',
      'HRC Consulting,1,ESSELLAMY Faiza,16/09/2025,CDI,EE9'
    ].join('\n')));
    const src = Object.assign(sources(), { staff });
    const p = Importer.plan(src, s.state(), TODAY);
    s.appendMany(p.events);
    const st = s.state();
    assert.strictEqual(st.employees.get('emp-1').name, 'Abdelhamid BOUNNA');
    assert.strictEqual(st.employees.get('emp-1').cin, 'AB1');
    assert.strictEqual(st.employees.get('emp-1').company, 'Horeca Export');
    const f = st.employees.get('emp-hrc-consulting-1');
    assert.ok(f && f.name === 'ESSELLAMY Faiza' && f.company === 'HRC Consulting' && f.hire === '2025-09-16');
    assert.strictEqual(Importer.plan(src, s.state(), TODAY).changes, 0);
  });

  await t('deux sources salariés (feuille + export) : la première prime, la seconde comble les vides', async () => {
    const s = await fresh();
    const csv = require('../js/csv');
    const a = Sheets.parseStaffRows(csv.parse('Matricule,Nom,Contrat,CIN\n1,BOUNNA Abdelhamid,CDI,\n'));
    const b = Sheets.parseStaffRows(csv.parse('Matricule,Nom,Contrat,CIN,N° CNSS\n1,BOUNNA Abdelhamid,CDD,AB1,555\n'));
    const staff = { employees: a.employees.concat(b.employees), contracts: {}, columns: {}, unknownHeaders: [] };
    s.appendMany(Importer.plan(Object.assign(sources(), { staff }), s.state(), TODAY).events);
    const e = s.state().employees.get('emp-1');
    assert.strictEqual(e.contract, 'CDI'); assert.strictEqual(e.cin, 'AB1'); assert.strictEqual(e.cnss, '555');
  });

  await t('sans calendrier : fiche salariés + historique importables (date d\'entrée initiale conservée, transfert en plus)', async () => {
    const s = await fresh();
    const csv = require('../js/csv');
    const staff = Sheets.parseStaffRows(csv.parse('Société,Matricule,Nom,Date d\'entrée société,Contrat\nHoreca Export,1,BOUNNA ABDELHAMID,01/07/2019,CDI\n'));
    assert.strictEqual(staff.employees[0].profile.companyEntry, '2019-07-01');
    assert.ok(staff.employees[0].hire === null);
    const src = { list: sources().list, reliq: sources().reliq, staff, calendars: [] };
    const p = Importer.plan(src, s.state(), TODAY);
    s.appendMany(p.events);
    const e = s.state().employees.get('emp-1');
    assert.strictEqual(e.hire, '2013-12-09');
    assert.strictEqual(e.companyEntry, '2019-07-01');
    assert.ok(e.history && e.history[2019]);
  });

  await t('codes AM, A, R, 0.5, A5 et « 3h » du calendrier : types, demi-journées, heures ; rejeu idempotent', async () => {
    const s = await fresh();
    const base = sources();
    const cal0 = base.calendars[base.calendars.length - 1];
    const emp0 = cal0.employees.find(e => /BOUNNA/i.test(e.name));
    const mk = (iso, v) => [iso, v];
    emp0.others = { MAL: new Map([['2026-03-02', { w: 1 }], ['2026-03-03', { w: 1 }]]), ABS: new Map([['2026-03-10', { w: 0.5 }], ['2026-03-11', { w: 0, hours: 3 }]]), REC: new Map([['2026-03-12', { w: 1 }]]) };
    base.calendars = [Object.assign({}, cal0, { year: 2026 })];
    const p = Importer.plan(base, s.state(), TODAY);
    s.appendMany(p.events);
    const abs = Array.from(s.state().absences.values()).filter(a => a.empId === 'emp-1' && a.start.startsWith('2026-03'));
    const by = ty => abs.filter(a => a.type === ty);
    assert.strictEqual(by('MAL').length, 1); assert.strictEqual(by('MAL')[0].days, 2);
    const absn = by('ABS');
    assert.ok(absn.some(a => a.days === 0.5 && a.half.length === 1));
    assert.ok(absn.some(a => a.hours === 3 && a.days === 0.38));
    assert.strictEqual(by('REC')[0].days, 1);
    assert.strictEqual(Importer.plan(base, s.state(), TODAY).changes, 0);
  });

  await t('fiche supprimée : disparaît avec ses congés, n\'est pas recréée par un nouvel import', async () => {
    const s = await fresh();
    s.appendMany(Importer.plan(sources(), s.state(), TODAY).events);
    assert.ok(s.state().employees.has('emp-1') && Array.from(s.state().absences.values()).some(a => a.empId === 'emp-1'));
    s.append('employee.del', 'emp-1', { name: 'Abdelhamid BOUNNA' }, '');
    const st = s.state();
    assert.ok(!st.employees.has('emp-1') && !Array.from(st.absences.values()).some(a => a.empId === 'emp-1'));
    assert.ok(st.log.some(l => /Fiche supprimée/.test(l.text)));
    const p = Importer.plan(sources(), s.state(), TODAY);
    s.appendMany(p.events);
    assert.ok(!s.state().employees.has('emp-1'));
    assert.ok(p.report.warnings.some(w => /supprimée/.test(w)));
    assert.strictEqual(Importer.plan(sources(), s.state(), TODAY).changes, 0);
  });

  await t('liste absente : import refusé avec un message clair', async () => {
    const s = await fresh();
    assert.throws(() => Importer.plan({ calendars: sources().calendars }, s.state(), TODAY), /Liste du personnel/);
  });

  console.log('\n' + n + ' tests passés');
})().catch(e => { console.error('ECHEC', e); process.exit(1); });
