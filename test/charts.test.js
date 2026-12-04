const assert = require('assert');
const C = require('../js/charts');

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok  -', name); };
const clean = s => { assert.ok(!/NaN|undefined|Infinity/.test(s), 'valeur invalide dans le SVG : ' + s.slice(0, 200)); return s; };
const MONTHS = 'JFMAMJJASOND'.split('');

t('courbe : deux séries, repère du mois courant, aucun NaN', () => {
  const s = clean(C.areaChart({ title: 'Congés pris', labels: MONTHS, series: [{ values: [3, 5, 2, 8, 6, 4, 0, 0, 0, 0, 0, 0] }, { values: [2, 4, 3, 7, 5, 5, 9, 12, 4, 3, 2, 6], style: 'ghost' }], highlight: 5 }));
  assert.ok(s.startsWith('<svg') && s.endsWith('</svg>'));
  assert.ok(s.includes('stroke-dasharray="4 4"') && s.includes('<circle'));
});

t('courbe : données vides ou toutes à zéro', () => {
  clean(C.areaChart({ labels: MONTHS, series: [{ values: new Array(12).fill(0) }] }));
  clean(C.areaChart({ labels: [], series: [] }));
  clean(C.areaChart({ labels: ['J'], series: [{ values: [4] }] }));
});

t('courbe : la trajectoire reste dans le cadre (pas de dépassement sous l\'axe)', () => {
  const s = C.areaChart({ labels: MONTHS, series: [{ values: [0, 0, 20, 0, 0, 20, 0, 0, 20, 0, 0, 0] }] });
  const ys = (s.match(/ C[^L]*/) || [''])[0].match(/,(-?\d+(\.\d+)?)/g).map(v => parseFloat(v.slice(1)));
  assert.ok(Math.min(...ys) >= 12 - 0.1 && Math.max(...ys) <= 184 + 0.1, 'y hors cadre : ' + Math.min(...ys) + ' / ' + Math.max(...ys));
});

t('jauge : 0, 84, plus de 100, et sans donnée', () => {
  assert.ok(clean(C.gauge(84, 'x')).includes('84%'));
  assert.ok(clean(C.gauge(0)).includes('0%'));
  const over = clean(C.gauge(130));
  assert.ok(over.includes('130%') && over.includes('stroke-dasharray="100 100"'));
  assert.ok(clean(C.gauge(null)).includes('—'));
  assert.ok(clean(C.gauge(NaN)).includes('—'));
});

t('mini-graphiques : cas limites', () => {
  clean(C.sparkline([0, 0, 0])); clean(C.sparkline([5])); clean(C.sparkline([1, 4, 2, 7]));
  assert.ok(clean(C.miniBars([1, 3, 2, 0, 5])).split('<rect').length === 6);
  clean(C.miniBars([0, 0]));
});

t('échelle : paliers lisibles', () => {
  assert.deepStrictEqual([0, 3, 7, 23, 120].map(C.niceMax), [4, 4, 8, 25, 120]);
});

console.log('\n' + n + ' tests passés');
