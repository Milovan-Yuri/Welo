const assert = require('assert');
const T = require('../js/theme');

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok  -', name); };

t('contraste : noir/blanc = 21, identique = 1', () => {
  assert.strictEqual(Math.round(T.contrast('#000000', '#FFFFFF')), 21);
  assert.strictEqual(T.contrast('#556347', '#556347'), 1);
});

t('mélange : 50 % noir + 50 % blanc = gris moyen', () => {
  assert.strictEqual(T.mix('#000000', '#FFFFFF', 0.5), '#808080');
});

t('chaque préréglage est lisible (texte ≥ 4,5, couleur principale ≥ 3, texte sur bouton ≥ 4,5)', () => {
  for (const [name, p] of Object.entries(T.PRESETS)) {
    assert.deepStrictEqual(T.checks(p.colors), [], name + ' : ' + T.checks(p.colors).join(' | '));
    const v = T.derive(p.colors);
    assert.ok(T.contrast(v['--accent'], v['--accent-fg']) >= 4.5, name + ' : texte sur bouton principal illisible');
    assert.ok(T.contrast(p.colors.text, v['--muted']) > 1 && T.contrast(v['--muted'], p.colors.panel) >= 3, name + ' : texte discret illisible');
  }
});

t('dérivation : toutes les variables attendues, valeurs valides', () => {
  const v = T.derive(T.PRESETS.olive.colors);
  for (const k of ['--bg', '--panel', '--fg', '--accent', '--accent-fg', '--accent-soft', '--sage', '--sage-soft', '--sand', '--sand-soft', '--line', '--muted', '--bad', '--bad-soft', '--warn', '--warn-soft', '--shadow', '--grad']) {
    assert.ok(v[k], 'manque ' + k);
  }
  for (const k of ['--bg', '--panel', '--accent', '--accent-soft', '--line', '--muted']) assert.ok(T.isHex(v[k]), k + ' = ' + v[k]);
});

t('alerte quand les couleurs sont illisibles', () => {
  const w = T.checks({ text: '#F0F0F0', panel: '#FFFFFF', bg: '#FFFFFF', accent: '#FAFAFA' });
  assert.ok(w.length >= 2, w.join(' | '));
});

t('thème invalide ou incomplet : retour aux valeurs par défaut sans erreur', () => {
  const s = T.sanitize({ name: 'x', colors: { accent: 'rouge', bg: '#123' } });
  assert.strictEqual(s.colors.accent, T.PRESETS.olive.colors.accent);
  assert.strictEqual(s.colors.bg, T.PRESETS.olive.colors.bg);
  assert.strictEqual(s.name, 'custom');
  assert.strictEqual(T.sanitize(null).colors.panel, '#FFFFFF');
});

t('thème sombre détecté : ombre et alertes adaptées', () => {
  const v = T.derive(T.PRESETS.nuit.colors);
  assert.ok(v['--shadow'].includes('0,0,0'));
  assert.ok(T.contrast(v['--bad'], T.PRESETS.nuit.colors.panel) >= 4.5);
});

console.log('\n' + n + ' tests passés');
