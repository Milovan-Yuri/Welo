const assert = require('assert');
const Dates = require('../js/dates');
const Rules = require('../js/rules');
const P = require('../js/projection');

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok  -', name); };
const ev = (i, type, entityId, data) => ({ id: 'e' + String(i).padStart(4, '0'), ts: '2026-01-01T00:00:' + String(i % 60).padStart(2, '0') + 'Z', device: 'd1', author: 't', type, entityId, data });
const TODAY = Dates.utc(2026, 5, 15); // 15/06/2026

// --- Prorata à l'anniversaire : Ikrame, entrée 20/04/2015, 10 ans le 20/04/2025
t('prorata anniversaire : 3 × 1,625 + 9 × 1,75 = 20,625 en 2025', () => {
  const hire = Dates.parse('20/04/2015');
  let sum = 0;
  for (let m = 0; m < 12; m++) sum += Rules.monthAccrual(hire, 2025, m, Rules.DEFAULT_RULES).days;
  assert.strictEqual(Dates.round2(sum), 20.63);
  assert.strictEqual(Dates.round2(Rules.monthAccrual(hire, 2025, 2, Rules.DEFAULT_RULES).days), 1.63); // mars
  assert.strictEqual(Dates.round2(Rules.monthAccrual(hire, 2025, 3, Rules.DEFAULT_RULES).days), 1.75); // avril
});

t('méthodes 1er janvier / 31 décembre : 19,5 et 21', () => {
  const hire = Dates.parse('20/04/2015');
  for (const [method, expected] of [['january', 19.5], ['december', 21]]) {
    const r = Object.assign({}, Rules.DEFAULT_RULES, { seniorityMethod: method });
    let sum = 0;
    for (let m = 0; m < 12; m++) sum += Rules.monthAccrual(hire, 2025, m, r).days;
    assert.strictEqual(Dates.round2(sum), expected, method);
  }
});

t('plafond 30 jours', () => {
  const hire = Dates.parse('01/01/1980');
  assert.strictEqual(Rules.annualRate(hire, 2026, 5, Rules.DEFAULT_RULES), 30);
});

t('prorata année d\'entrée : mois d\'entrée compté / mois révolus', () => {
  const hire = Dates.parse('05/02/2024');
  const sum = r => { let s = 0; for (let m = 0; m < 12; m++) s += Rules.monthAccrual(hire, 2024, m, r).days; return Dates.round2(s); };
  assert.strictEqual(sum(Rules.DEFAULT_RULES), 16.5); // fév → déc = 11 mois
  assert.strictEqual(sum(Object.assign({}, Rules.DEFAULT_RULES, { monthMode: 'completed' })), 15); // mars → déc = 10 mois
});

// --- Projection / grand livre
function baseEvents() {
  return [
    ev(1, 'employee.set', 'emp-1', { matricule: 1, name: 'Hamid', hire: '2013-12-09' }),
    ev(2, 'employee.set', 'emp-31', { matricule: 31, name: 'Badr', hire: '2026-04-07' }),
    ev(3, 'opening.set', 'emp-1', { asOf: '2022-12-31', days: 32.5, source: 'import' }),
    ev(4, 'absence.set', 'abs-1', { empId: 'emp-1', type: 'CP', start: '2026-03-02', end: '2026-03-06', dates: ['2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06'], half: [], days: 5, status: 'valide', source: 'manual' }),
    ev(5, 'absence.set', 'abs-2', { empId: 'emp-1', type: 'MAL', start: '2026-04-01', end: '2026-04-02', dates: ['2026-04-01', '2026-04-02'], half: [], days: 2, status: 'valide', source: 'manual' }),
    ev(6, 'adjustment.add', 'adj-1', { empId: 'emp-1', date: '2025-06-30', days: 2, reason: 'Régularisation' })
  ];
}

t('employé entré en 2026 : années 2023-2025 non démarrées, droit à partir d\'avril', () => {
  const st = P.reduce(baseEvents());
  const { rows } = P.yearRows(st, 'emp-31', TODAY);
  assert.deepStrictEqual(rows.slice(0, 3).map(r => r.started), [false, false, false]);
  assert.strictEqual(rows[3].droit, 13.5); // avril → décembre = 9 mois × 1,5
  assert.strictEqual(rows[3].acquis, 4.5); // avril → juin = 3 mois
});

t('maladie non déduite, congé annuel déduit, ajustement pris en compte', () => {
  const st = P.reduce(baseEvents());
  const r2026 = P.yearRows(st, 'emp-1', TODAY).rows.find(r => r.year === 2026);
  assert.strictEqual(r2026.pris, 5);
  assert.strictEqual(r2026.byType.MAL, 2);
  const r2025 = P.yearRows(st, 'emp-1', TODAY).rows.find(r => r.year === 2025);
  assert.strictEqual(r2025.adj, 2);
});

t('le grand livre aboutit exactement au solde à ce jour', () => {
  const st = P.reduce(baseEvents());
  for (const id of ['emp-1', 'emp-31']) {
    const lines = P.ledger(st, id, TODAY);
    const last = lines[lines.length - 1].balance;
    const cur = P.yearRows(st, id, TODAY).current.soldeAjd;
    assert.strictEqual(last, cur, id);
  }
});

t('demi-journée : 0,5 jour décompté', () => {
  const evs = baseEvents().concat([ev(7, 'absence.set', 'abs-3', { empId: 'emp-1', type: 'CP', start: '2026-05-04', end: '2026-05-04', dates: ['2026-05-04'], half: ['2026-05-04'], days: 0.5, status: 'valide', source: 'manual' })]);
  const st = P.reduce(evs);
  assert.strictEqual(P.yearRows(st, 'emp-1', TODAY).rows.find(r => r.year === 2026).pris, 5.5);
});

t('absence annulée ou refusée : non comptée', () => {
  const evs = baseEvents().concat([ev(7, 'absence.cancel', 'abs-1', {})]);
  const st = P.reduce(evs);
  assert.strictEqual(P.yearRows(st, 'emp-1', TODAY).rows.find(r => r.year === 2026).pris, 0);
});

t('règles datées : un changement à partir du 01/01/2026 ne modifie pas 2025', () => {
  const before = P.reduce(baseEvents());
  const rule = ev(8, 'rule.set', 'rule', { effectiveFrom: '2026-01-01', values: { baseAnnual: 20 }, label: 'Test' });
  const after = P.reduce(baseEvents().concat([rule]));
  const a = P.yearRows(before, 'emp-1', TODAY).rows, b = P.yearRows(after, 'emp-1', TODAY).rows;
  assert.strictEqual(a.find(r => r.year === 2025).droit, b.find(r => r.year === 2025).droit);
  assert.ok(b.find(r => r.year === 2026).droit > a.find(r => r.year === 2026).droit);
});

t('simulation d\'impact : écart par salarié sans modifier les événements', () => {
  const evs = baseEvents();
  const sim = P.simulateRule(evs, { effectiveFrom: '2026-01-01', values: { seniorityMethod: 'december' } }, TODAY);
  assert.strictEqual(sim.length, 2);
  assert.ok(sim.every(s => typeof s.deltaAjd === 'number'));
  assert.strictEqual(P.reduce(evs).rules.length, 1);
});

t('dates : plages consécutives (week-end et férié ne coupent pas)', () => {
  const hol = new Set(['2026-03-04']);
  const r = Dates.runs(['2026-03-02', '2026-03-03', '2026-03-05', '2026-03-06', '2026-03-09', '2026-03-12'], hol);
  assert.deepStrictEqual(r.map(x => x.length), [5, 1]);
});

t('limite du report (art. 240) : le solde reporté est plafonné au droit de l\'année précédente, avec ligne au grand livre', () => {
  const events = [
    ev(1, 'employee.set', 'emp-9', { matricule: 9, name: 'Test REPORT', hire: '2015-04-20' }),
    ev(2, 'opening.set', 'emp-9', { asOf: '2022-12-31', days: 40 })
  ];
  const libre = P.reduce(events);
  const rl = P.yearRows(libre, 'emp-9', TODAY);
  assert.strictEqual(rl.rows.find(r => r.year === 2024).report, rl.rows.find(r => r.year === 2023).solde); // sans limite : tout se cumule
  assert.ok(rl.warnings.some(w => /art\. 240/.test(w)), 'alerte de cumul > 2 ans');
  const limite = P.reduce(events.concat([ev(3, 'rule.set', 'rule', { effectiveFrom: '2024-01-01', label: 'limite', reason: '', values: { carryLimit: 'oneYear' } })]));
  const r = P.yearRows(limite, 'emp-9', TODAY);
  const r23 = r.rows.find(r => r.year === 2023), r24 = r.rows.find(r => r.year === 2024);
  assert.strictEqual(r23.expired, 0); // la limite s'applique à partir de 2024
  assert.strictEqual(r24.report, r23.droit); // report ramené au droit 2023
  assert.strictEqual(r24.expired, Dates.round2(r23.solde - r23.droit));
  const led = P.ledger(limite, 'emp-9', TODAY);
  const line = led.find(l => l.kind === 'expiry');
  assert.ok(line && line.delta === -r24.expired && line.date === '2024-01-01');
  assert.strictEqual(led[led.length - 1].balance, r.current.soldeAjd); // grand livre = tableau annuel
});

console.log('\n' + n + ' tests passés');
