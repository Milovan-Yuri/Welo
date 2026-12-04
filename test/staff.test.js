const assert = require('assert');
const S = require('../js/sheets');
let n = 0; const t = (name, fn) => { fn(); n++; };
const rows = [
  ['Effectif HORECA', '', ''],
  ['Matricule', 'Nom', 'Prénom', 'Date d\'entrée', 'Contrat', 'Poste', 'CIN', 'N° CNSS', 'Situation familiale', 'Nombre d\'enfants', 'Date de naissance', 'Téléphone', 'Date de sortie', 'Salaire'],
  ['1', 'BOUNNA', 'Abdelhamid', '03/01/2022', 'CDI', 'Directeur', 'AB123456', '123456789', 'Marié', '2', '12/05/1985', '0600000000', '', '9000'],
  ['2', 'AMAD', 'Zakariaa', '15/03/2023', 'CDD', 'Serveur', 'CD654321', '', 'Célibataire', '0', '', '', '', ''],
  ['3', 'SINNI', 'Badr', '01/01/2026', 'Démission', 'Cuisinier', '', '', '', '', '', '', '30/09/2026', ''],
  ['', '', '', '', '', '', '', '', '', '', '', '', '', '']
];
t('colonnes reconnues, ordre libre, nom = prénom + nom', () => {
  const r = S.parseStaffRows(rows);
  assert.strictEqual(r.employees.length, 3);
  assert.strictEqual(r.employees[0].name, 'Abdelhamid BOUNNA');
  assert.strictEqual(r.employees[0].matricule, 1);
  assert.deepStrictEqual([r.columns.cin.header, r.columns.cnss.header, r.columns.family.header], ['CIN', 'N° CNSS', 'Situation familiale']);
  assert.deepStrictEqual(r.unknownHeaders, ['Salaire']);
});
t('profil : contrat, CIN, CNSS, enfants nombre, naissance ISO ; vides ignorés', () => {
  const r = S.parseStaffRows(rows);
  const p = r.employees[0].profile;
  assert.strictEqual(p.contract, 'CDI'); assert.strictEqual(p.cin, 'AB123456'); assert.strictEqual(p.children, 2);
  assert.strictEqual(p.birth, '1985-05-12'); assert.strictEqual(p.family, 'Marié');
  assert.ok(!('cnss' in r.employees[1].profile));
  assert.strictEqual(r.employees[1].profile.children, 0);
});
t('valeurs de contrat comptées ; date de sortie lue', () => {
  const r = S.parseStaffRows(rows);
  assert.deepStrictEqual(r.contracts, { CDI: 1, CDD: 1, 'Démission': 1 });
  assert.strictEqual(r.employees[2].exit.toISOString().slice(0, 10), '2026-09-30');
});
t('detect : feuille avec colonne Contrat = fiche salariés', () => {
  assert.strictEqual(S.detect(rows).role, 'staff');
});
t('refus d\'une feuille sans en-têtes reconnus', () => {
  assert.throws(() => S.parseStaffRows([['a', 'b'], ['1', '2']]));
});
t('calendrier : AM, A, R, 0.5, A5, 3h reconnus ; D ignoré ; code inconnu signalé', () => {
  const iso = ['2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06', '2026-03-09', '2026-03-10', '2026-03-11'];
  const dates = ['Salarié', 'Embauche', ...Array.from({ length: 31 }, (_, i) => '2026-03-' + String(i + 1).padStart(2, '0'))];
  const row = ['Test PERSONNE', '01/01/2020', 'AM', 'A', 'R', '0.5', 'A5', '3h', 'D', 'ZZ', 'C'];
  const r = S.parseCalendarRows([dates, row]);
  const e = r.employees[0];
  assert.deepStrictEqual([e.others.MAL.size, e.others.REC.size], [1, 1]);
  assert.strictEqual(e.others.ABS.size, 4);
  assert.deepStrictEqual(Array.from(e.others.ABS.values()).map(v => v.w + '/' + (v.hours || '')), ['1/', '0.5/', '0.5/', '0/3']);
  assert.strictEqual(r.ignored.D, 1); assert.deepStrictEqual(r.ignored.other, { ZZ: 1 });
});
console.log(n + ' tests passés');
