const assert = require('assert');
const Dates = require('../js/dates');
const H = require('../js/holidays');
let n = 0; const t = (name, fn) => { fn(); n++; };

t('Pâques 2024 et 2026', () => {
  assert.strictEqual(Dates.iso(H.easter(2024)), '2024-03-31');
  assert.strictEqual(Dates.iso(H.easter(2026)), '2026-04-05');
});
t('fériés français 2026 : 11 dates, Ascension 14 mai, Pentecôte 25 mai', () => {
  const m = new Map(H.french(2026));
  assert.strictEqual(m.size, 11);
  assert.ok(m.has('2026-04-06') && m.has('2026-05-14') && m.has('2026-05-25') && m.has('2026-12-25'));
});
t('génération : FR seul par défaut, civils marocains en option, fusion des doublons', () => {
  const a = H.generate([2026]);
  assert.strictEqual(a.size, 11);
  assert.ok(!a.has('2026-07-30'));
  const b = H.generate([2026], { maCivil: true });
  assert.ok(b.has('2026-07-30') && b.has('2026-11-06'));
  assert.deepStrictEqual(b.get('2026-01-01').kinds, ['fr', 'ma']);
  assert.strictEqual(H.generate([2026], { fr: false }).size, 0);
});
t('tableau collé : formats de date variés, libellé conservé, deux jours', () => {
  const items = H.parseTable([
    'Date\tFête',
    '20/03/2026\tAïd al-Fitr',
    'Aïd al-Adha ; 27 mai 2026 ; 28 mai 2026',
    '2026-06-17 - 1er Moharram',
    ['', '16/09/2026', 'Aïd Al Mawlid', ''],
    'ligne sans date'
  ]);
  assert.deepStrictEqual(items.map(i => i.date), ['2026-03-20', '2026-05-27', '2026-05-28', '2026-06-17', '2026-09-16']);
  assert.strictEqual(items[0].label, 'Aïd al-Fitr');
  assert.strictEqual(items[1].label, 'Aïd al-Adha');
  assert.strictEqual(items[3].label, '1er Moharram');
  assert.strictEqual(items[4].label, 'Aïd Al Mawlid');
});
console.log(n + ' tests passés');
