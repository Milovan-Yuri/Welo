const assert = require('assert');
const Dates = require('../js/dates');
const PR = require('../js/payroll');
const { Store, MemoryPersistence } = require('../js/store');
const TODAY = Dates.parse('2026-12-04');

(async () => {
  let n = 0; const t = async (name, fn) => { try { await fn(); n++; console.log('ok  - ' + name); } catch (e) { console.log('ECHEC', e); process.exitCode = 1; } };
  const s = await Store.open(new MemoryPersistence());
  s.append('employee.set', 'emp-1', { matricule: 1, name: 'Abdelhamid BOUNNA', hire: '2013-12-09', company: 'Horeca Export', job: 'Directeur', contract: 'CDI Validé', salaryNet: 9000 });
  s.append('employee.set', 'emp-2', { matricule: 2, name: 'SKIRI IKRAME', hire: '2026-02-16', company: 'Horeca Export', contract: 'CDI Validé' });
  s.append('employee.set', 'emp-3', { matricule: 1, name: 'ESSELLAMY Faiza', hire: '2025-09-16', company: 'HRC Consulting', contract: 'CDI Validé' });
  s.append('employee.set', 'emp-4', { matricule: 4, name: 'Ancien SORTI', hire: '2020-01-01', company: 'Horeca Export', contract: 'Démission' });
  const ab = (id, emp, type, dates, extra) => s.append('absence.set', id, Object.assign({ empId: emp, type, start: dates[0], end: dates[dates.length - 1], dates, half: [], days: dates.length, status: 'valide', source: 'manual' }, extra || {}));
  ab('a1', 'emp-1', 'CP', ['2026-03-02', '2026-03-03', '2026-03-04']);
  ab('a2', 'emp-1', 'ABS', ['2026-03-10'], { half: ['2026-03-10'], days: 0.5 });
  ab('a3', 'emp-1', 'ABS', ['2026-03-11'], { hours: 4, days: 0.5 });
  ab('a4', 'emp-1', 'MAL', ['2026-03-12', '2026-03-13']);
  s.append('payroll.set', 'emp-1|2026-03', { advance: 500, obs: 'Prime à revoir' });
  const st = s.state();

  await t('séparation nom / prénom', () => {
    assert.deepStrictEqual(PR.splitName('Abdelhamid BOUNNA'), { last: 'BOUNNA', first: 'Abdelhamid' });
    assert.deepStrictEqual(PR.splitName('BOUNNA ABDELHAMID'), { last: 'BOUNNA', first: 'ABDELHAMID' });
    assert.deepStrictEqual(PR.splitName('EL OUANZI Achraf'), { last: 'EL OUANZI', first: 'Achraf' });
  });
  await t('Horeca, mars : 2 salariés (hors démissionnaire), détail de Hamid', () => {
    const nav = PR.build(st, { company: 'Horeca Export', year: 2026, month: 2 }, TODAY);
    const r = nav.rows.find(x => x.id === 'emp-1');
    assert.strictEqual(r.cp, 3);
    assert.strictEqual(r.absence, 1);        // 0,5 j + 4 h (0,5 j)
    assert.strictEqual(r.worked, 26 - 3 - 1 - 2); // maladie 2 j retirée des jours travaillés
    assert.strictEqual(r.advance, 500);
    assert.ok(/Maladie 2 j/.test(r.obs) && /Absence 4 h/.test(r.obs) && /Prime à revoir/.test(r.obs));
    assert.strictEqual(r.lastName, 'BOUNNA'); assert.strictEqual(r.seniority, 12);
    assert.strictEqual(r.salaryNet, 9000);
    assert.strictEqual(typeof r.cumul, 'number');
    assert.strictEqual(PR.build(st, { company: 'Horeca Export', year: 2026, month: 2 }, TODAY).rows.length, 2);
  });
  await t('arrivée en cours de mois : jours prorata lundi-samedi', () => {
    const nav = PR.build(st, { company: 'Horeca Export', year: 2026, month: 1 }, TODAY);
    const r = nav.rows.find(x => x.id === 'emp-2');
    assert.strictEqual(r.worked, PR.monSat(Dates.parse('2026-02-16'), Dates.parse('2026-02-28')));
    assert.ok(/Entrée le 16\/02\/2026/.test(r.obs));
    assert.ok(!PR.build(st, { company: 'Horeca Export', year: 2026, month: 0 }, TODAY).rows.some(x => x.id === 'emp-2'), 'pas encore entrée en janvier');
  });
  await t('société : HRC séparée de Horeca malgré le même matricule', () => {
    const nav = PR.build(st, { company: 'HRC Consulting', year: 2026, month: 2 }, TODAY);
    assert.deepStrictEqual(nav.rows.map(r => r.id), ['emp-3']);
    assert.strictEqual(nav.rows[0].worked, 26);
  });
  await t('anciens inclus sur demande ; export CSV et TSV avec en-tête en ligne 8', () => {
    const nav = PR.build(st, { company: 'Horeca Export', year: 2026, month: 2, includeFormer: true }, TODAY);
    assert.ok(nav.rows.some(r => r.id === 'emp-4'));
    const rows = PR.toRows(nav);
    assert.strictEqual(rows[7][0], 'Date Embauche'); assert.strictEqual(rows[7][19], 'Obs');
    assert.strictEqual(rows[8].length, 20);
    assert.ok(PR.toCsv(nav).startsWith('﻿Navette de Paie 2026'));
    assert.ok(PR.toTsv(nav).split('\n')[7].split('\t').length === 20);
  });
  console.log(n + ' tests passés');
})();
