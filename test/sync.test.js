const assert = require('assert');
const { Store, MemoryPersistence } = require('../js/store');
const { Vault } = require('../js/vault');
const Sync = require('../js/sync');

let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log('ok  -', name); };
let tick = 0;
const clock = () => new Date(Date.UTC(2026, 0, 1, 0, 0, tick++)).toISOString();

(async () => {
  await t('chiffrement : aller-retour, mauvaise phrase refusée, données illisibles sans clé', async () => {
    const { vault, descriptor } = await Vault.create('phrase-secrete');
    const c = await vault.encrypt('{"nom":"Hamid"}');
    assert.ok(!c.includes('Hamid'));
    assert.strictEqual(await vault.decrypt(c), '{"nom":"Hamid"}');
    const v2 = await Vault.unlock('phrase-secrete', descriptor);
    assert.strictEqual(await v2.decrypt(c), '{"nom":"Hamid"}');
    await assert.rejects(() => Vault.unlock('mauvaise', descriptor), /incorrecte/);
  });

  await t('deux appareils : synchro bidirectionnelle sans perte ni doublon', async () => {
    const backend = new Sync.MemoryBackend();
    const A = await Store.open(new MemoryPersistence(), { clock });
    const B = await Store.open(new MemoryPersistence(), { clock });
    assert.notStrictEqual(A.deviceId, B.deviceId);
    A.meta.author = 'Bureau'; B.meta.author = 'Mobile';
    const vault = await Sync.openVault(backend, Vault, 'phrase');
    const vaultB = await Sync.openVault(backend, Vault, 'phrase'); // 2e appareil : vérifie la phrase existante

    A.append('employee.set', 'emp-1', { matricule: 1, name: 'Hamid', hire: '2013-12-09' });
    let r = await Sync.sync(A, backend, vault);
    assert.deepStrictEqual([r.pulled, r.pushed], [0, 1]);

    B.append('employee.set', 'emp-2', { matricule: 8, name: 'Ikrame', hire: '2015-04-20' });
    r = await Sync.sync(B, backend, vaultB);
    assert.deepStrictEqual([r.pulled, r.pushed], [1, 1]);

    r = await Sync.sync(A, backend, vault);
    assert.deepStrictEqual([r.pulled, r.pushed], [1, 0]);
    assert.strictEqual(A.state().employees.size, 2);
    assert.strictEqual(B.state().employees.size, 2);

    r = await Sync.sync(A, backend, vault); // rien de neuf
    assert.deepStrictEqual([r.pulled, r.pushed], [0, 0]);
    assert.strictEqual(A.events.length, B.events.length);
  });

  await t('conflit : même absence modifiée sur deux appareils, la dernière modification gagne partout', async () => {
    const backend = new Sync.MemoryBackend();
    const A = await Store.open(new MemoryPersistence(), { clock });
    const B = await Store.open(new MemoryPersistence(), { clock });
    const vA = await Sync.openVault(backend, Vault, 'p');
    const vB = await Sync.openVault(backend, Vault, 'p');
    A.append('absence.set', 'abs-1', { empId: 'e', type: 'CP', start: '2026-03-02', end: '2026-03-02', dates: ['2026-03-02'], days: 1, status: 'valide' });
    await Sync.sync(A, backend, vA); await Sync.sync(B, backend, vB);
    A.append('absence.set', 'abs-1', { note: 'version A' });
    B.append('absence.set', 'abs-1', { note: 'version B' }); // plus récent
    await Sync.sync(A, backend, vA); await Sync.sync(B, backend, vB); await Sync.sync(A, backend, vA);
    assert.strictEqual(A.state().absences.get('abs-1').note, 'version B');
    assert.strictEqual(B.state().absences.get('abs-1').note, 'version B');
  });

  await t('notification quand une règle est modifiée depuis un autre appareil', async () => {
    const backend = new Sync.MemoryBackend();
    const A = await Store.open(new MemoryPersistence(), { clock });
    const B = await Store.open(new MemoryPersistence(), { clock });
    const vA = await Sync.openVault(backend, Vault, 'p');
    const vB = await Sync.openVault(backend, Vault, 'p');
    A.meta.author = 'Bureau';
    A.append('rule.set', 'rule', { effectiveFrom: '2026-01-01', values: { seniorityMethod: 'anniversary' }, label: 'Prorata à l\'anniversaire' });
    await Sync.sync(A, backend, vA);
    await Sync.sync(B, backend, vB);
    assert.strictEqual(B.meta.notifications.length, 1);
    assert.ok(/Règles modifiées/.test(B.meta.notifications[0].text));
    assert.strictEqual(A.meta.notifications.length, 0); // pas de notification pour ses propres changements
  });

  await t('mauvaise phrase secrète sur le 2e appareil : refusé, aucune donnée lue', async () => {
    const backend = new Sync.MemoryBackend();
    await Sync.openVault(backend, Vault, 'bonne');
    await assert.rejects(() => Sync.openVault(backend, Vault, 'mauvaise'), /incorrecte/);
  });

  await t('persistance : rouvrir le magasin retrouve les événements et l\'identifiant d\'appareil', async () => {
    const p = new MemoryPersistence();
    const A = await Store.open(p, { clock });
    A.append('employee.set', 'emp-1', { matricule: 1, name: 'Hamid' });
    await new Promise(r => setTimeout(r, 5));
    const A2 = await Store.open(p, { clock });
    assert.strictEqual(A2.deviceId, A.deviceId);
    assert.strictEqual(A2.events.length, 1);
  });

  await t('ordre : événements créés dans la même milliseconde, rejoués dans l\'ordre de création (même après relecture)', async () => {
    const frozen = () => '2026-01-01T00:00:00.000Z';
    const A = await Store.open(new MemoryPersistence(), { clock: frozen });
    for (let i = 0; i < 50; i++) A.append('absence.set', 'abs-1', { note: 'v' + i });
    assert.strictEqual(A.state().absences.get('abs-1').note, 'v49');
    const back = () => '2025-12-31T23:59:59.000Z'; // horloge qui recule : l'horodatage ne recule pas
    A.clock = back;
    A.append('absence.set', 'abs-1', { note: 'dernier' });
    assert.strictEqual(A.state().absences.get('abs-1').note, 'dernier');
  });

  console.log('\n' + n + ' tests passés');
})().catch(e => { console.error('ECHEC', e); process.exit(1); });
