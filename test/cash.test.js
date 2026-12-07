const assert = require('assert');
const Cash = require('../js/cash');
const { Store, MemoryPersistence } = require('../js/store');

(async () => {
  let n = 0; const t = async (name, fn) => { try { await fn(); n++; console.log('ok  - ' + name); } catch (e) { console.log('ECHEC', e); process.exitCode = 1; } };
  const rows = [
    ['Journal de caisse'],
    ['Type de Mouvement', 'Qui ??', 'Date', 'Numéro de Facture', 'Fournisseur', 'Détail', 'Montant TTC', 'Remis ?', 'Montant HT', 'TVA', 'Solde Caisse'],
    ['Dépôt', 'Abdel', '02/11/2026', '', '', 'Alimentation', 'dh10 000,00', '', '', '', 'dh12 000,00'],
    ['Achat', 'Faiza', '03/11/2026', 'F-12', 'Papeterie', 'Ramettes', '-dh1 200,50', 'oui', '1 000,42', '200,08', 'dh10 799,50'],
    ['Achat', 'Faiza', '03/11/2026', 'F-12', 'Papeterie', 'Ramettes', 'dh1 200,50', 'oui', '1 000,42', '200,08', 'dh9 599,00'],
    ['', '', '', '', '', '', '', '', '', '', '']
  ];
  const mk = async () => Store.open(new MemoryPersistence());
  await t('montants et dates', () => {
    assert.strictEqual(Cash.parseMoney('dh10 000,00'), 10000);
    assert.strictEqual(Cash.parseMoney('-dh5 000,00'), -5000);
    assert.strictEqual(Cash.parseMoney('(dh5,50)'), -5.5);
    assert.strictEqual(Cash.parseMoney(''), null);
    assert.strictEqual(Cash.parseDate('03/11/2026'), '2026-11-03');
  });
  await t('lecture du journal', () => {
    const p = Cash.parseCashRows(rows);
    assert.strictEqual(p.entries.length, 3);
    assert.strictEqual(p.entries[1].amount, -1200.5); assert.strictEqual(p.entries[1].supplier, 'Papeterie');
    assert.strictEqual(p.entries[2].sheetBalance, 9599);
    assert.throws(() => Cash.parseCashRows([['a', 'b']]));
  });
  await t('import idempotent, doublons légitimes conservés, report', async () => {
    const s = await mk();
    const p = Cash.parseCashRows(rows);
    const pl = Cash.plan(p, s.state());
    assert.strictEqual(pl.report.added.length, 3); assert.strictEqual(pl.report.opening, 2000);
    s.appendMany(pl.events);
    const L = Cash.ledger(Array.from(s.state().cash.values()));
    assert.strictEqual(L[L.length - 1].balance, 9599);
    assert.strictEqual(Cash.plan(p, s.state()).changes, 0);
    const sm = Cash.summary(L, '2026-11-01', '2026-11-30'); assert.strictEqual(sm.in, 10000); assert.strictEqual(sm.out, 2401);
  });
  await t('une ligne supprimée ou modifiée dans le portail n\'est pas rétablie', async () => {
    const s = await mk();
    const p = Cash.parseCashRows(rows);
    s.appendMany(Cash.plan(p, s.state()).events);
    const ids = Array.from(s.state().cash.keys()).filter(i => i !== 'cash-imp-open');
    s.append('cash.del', ids[0], {}, '');
    s.append('cash.set', ids[1], { locked: true, detail: 'corrigé' }, '');
    const pl = Cash.plan(p, s.state());
    assert.strictEqual(pl.changes, 0); assert.strictEqual(pl.report.skipped, 1);
    assert.strictEqual(s.state().cash.get(ids[1]).detail, 'corrigé');
  });
  await t('contrôle de caisse', async () => {
    const s = await mk();
    s.appendMany(Cash.plan(Cash.parseCashRows(rows), s.state()).events);
    s.append('cashcheck.set', '2026-11-03', { counted: 9590 }, '');
    const L = Cash.ledger(Array.from(s.state().cash.values()));
    assert.strictEqual(Cash.balanceAt(L, '2026-11-03'), 9599);
    assert.strictEqual(s.state().cashChecks.get('2026-11-03').counted, 9590);
  });
  await t('le sens est imposé par le type', () => {
    assert.strictEqual(Cash.withSign('Achat', 12), -12); assert.strictEqual(Cash.withSign('Retrait', -5), -5);
    assert.strictEqual(Cash.withSign('Dépôt', -7), 7); assert.strictEqual(Cash.withSign('Divers', -7), -7);
  });
  await t('colonne TTC inversée dans la feuille : type vide', () => {
    assert.deepStrictEqual(Cash.fromSheet('', 300), { type: 'Achat', amount: -300 });
    assert.deepStrictEqual(Cash.fromSheet('', -278.3), { type: 'Dépôt', amount: 278.3 });
    assert.deepStrictEqual(Cash.fromSheet('Retrait', 50), { type: 'Retrait', amount: -50 });
    const p = Cash.parseCashRows([['Date', 'Montant TTC', 'Solde Caisse'], ['01/12/2026', 'dh300,00', 'dh2 700,00'], ['02/12/2026', '-dh100,00', 'dh2 800,00']]);
    assert.deepStrictEqual(p.entries.map(e => e.amount), [-300, 100]);
  });
  await t('date de début du solde', async () => {
    const s = await mk();
    s.append('settings.set', 'settings', { cashStart: '2026-11-03' }, '');
    const pl = Cash.plan(Cash.parseCashRows(rows), s.state());
    assert.strictEqual(pl.report.added.length, 2); assert.strictEqual(pl.report.before, 1);
    s.appendMany(pl.events);
    const L = Cash.ledger(Array.from(s.state().cash.values()));
    assert.strictEqual(L[L.length - 1].balance, 9599);
  });
  await t('solde initial saisi : remplace celui de la feuille', async () => {
    const s = await mk();
    s.append('settings.set', 'settings', { cashOpening: 500 }, '');
    const pl = Cash.plan(Cash.parseCashRows(rows), s.state());
    assert.ok(!pl.events.some(e => e.entityId === 'cash-imp-open')); assert.strictEqual(pl.report.opening, null);
  });
  console.log(n + ' tests passés');
})();
