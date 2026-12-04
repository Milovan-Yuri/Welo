(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Theme = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Six couleurs de base ; tout le reste (teintes douces, lignes, texte discret, dégradé) en est déduit.
  const FIELDS = [
    ['bg', 'Fond de page'], ['panel', 'Cartes'], ['text', 'Texte'],
    ['accent', 'Couleur principale'], ['sage', 'Couleur secondaire'], ['sand', 'Teinte neutre']
  ];

  const PRESETS = {
    olive: { label: 'Olive', colors: { bg: '#F1EEE3', panel: '#FFFFFF', text: '#1F2420', accent: '#556347', sage: '#9CAF88', sand: '#D9CBA9' } },
    ocean: { label: 'Océan', colors: { bg: '#EBF0F2', panel: '#FFFFFF', text: '#17252B', accent: '#2F5D73', sage: '#8FB3C2', sand: '#D5D9D2' } },
    terre: { label: 'Terre cuite', colors: { bg: '#F4EDE6', panel: '#FFFFFF', text: '#2A1F1A', accent: '#9A4E36', sage: '#D9A98F', sand: '#E7D2B6' } },
    nuit: { label: 'Nuit', colors: { bg: '#141816', panel: '#1E2421', text: '#ECEFEA', accent: '#8DBB8A', sage: '#4F6B52', sand: '#3A3F36' } }
  };
  const DEFAULT_NAME = 'olive';

  const hex = c => {
    const m = String(c || '').trim().match(/^#?([0-9a-f]{6})$/i);
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const toHex = rgb => '#' + rgb.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
  const isHex = c => hex(c) !== null;

  // Mélange : `w` de a, le reste de b
  function mix(a, b, w) {
    const x = hex(a), y = hex(b);
    return toHex(x.map((v, i) => v * w + y[i] * (1 - w)));
  }
  function luminance(c) {
    const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const [r, g, b] = hex(c).map(f);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function contrast(a, b) {
    const la = luminance(a), lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }
  const readable = bg => (contrast(bg, '#FFFFFF') >= contrast(bg, '#1B1B1B') ? '#FFFFFF' : '#1B1B1B');

  // Variables CSS déduites des six couleurs
  function derive(colors) {
    const c = Object.assign({}, PRESETS[DEFAULT_NAME].colors, colors);
    const dark = luminance(c.panel) < 0.2;
    const bad = dark ? '#FF9A90' : '#B3423A';
    const warn = dark ? '#F2C14E' : '#8A5A00';
    return {
      '--bg': c.bg, '--panel': c.panel, '--fg': c.text,
      '--accent': c.accent, '--accent-fg': readable(c.accent),
      '--accent-soft': mix(c.accent, c.panel, 0.12),
      '--sage': c.sage, '--sage-soft': mix(c.sage, c.panel, 0.35),
      '--sand': c.sand, '--sand-soft': mix(c.sand, c.panel, 0.45),
      '--line': mix(c.text, c.panel, 0.1), '--muted': mix(c.text, c.panel, 0.6),
      '--bad': bad, '--bad-soft': mix(bad, c.panel, 0.13),
      '--warn': warn, '--warn-soft': mix(warn, c.panel, 0.16),
      '--shadow': dark ? '0 8px 28px rgba(0,0,0,.4)' : '0 6px 22px rgba(60,55,35,.08)',
      '--grad': 'linear-gradient(135deg, ' + c.sage + ', ' + c.accent + ')'
    };
  }

  // Alertes de lisibilité (seuils WCAG : 4,5 pour le texte, 3 pour les éléments graphiques)
  function checks(colors) {
    const c = Object.assign({}, PRESETS[DEFAULT_NAME].colors, colors);
    const out = [];
    const t = contrast(c.text, c.panel);
    if (t < 4.5) out.push('Le texte est peu lisible sur les cartes (contraste ' + t.toFixed(1) + ', minimum 4,5).');
    const tb = contrast(c.text, c.bg);
    if (tb < 4.5) out.push('Le texte est peu lisible sur le fond de page (contraste ' + tb.toFixed(1) + ', minimum 4,5).');
    const a = contrast(c.accent, c.panel);
    if (a < 3) out.push('La couleur principale ressort peu sur les cartes (contraste ' + a.toFixed(1) + ', minimum 3).');
    const ab = contrast(c.accent, c.bg);
    if (ab < 3) out.push('La couleur principale ressort peu sur le fond (contraste ' + ab.toFixed(1) + ', minimum 3).');
    return out;
  }

  function sanitize(theme) {
    const base = PRESETS[DEFAULT_NAME].colors;
    const colors = {};
    for (const [k] of FIELDS) colors[k] = theme && theme.colors && isHex(theme.colors[k]) ? ('#' + hex(theme.colors[k]).map(v => v.toString(16).padStart(2, '0')).join('')).toUpperCase() : base[k];
    return { name: theme && PRESETS[theme.name] ? theme.name : 'custom', colors };
  }

  function apply(theme, el) {
    const vars = derive(sanitize(theme).colors);
    const target = el || document.documentElement;
    for (const k in vars) target.style.setProperty(k, vars[k]);
    target.style.colorScheme = luminance(vars['--panel']) < 0.2 ? 'dark' : 'light';
  }

  const KEY = 'rh.theme';
  function loadLocal() { try { const s = localStorage.getItem(KEY); return s ? sanitize(JSON.parse(s)) : null; } catch (e) { return null; } }
  function saveLocal(theme) { try { localStorage.setItem(KEY, JSON.stringify(theme)); } catch (e) { /* ignoré */ } }

  return { FIELDS, PRESETS, DEFAULT_NAME, mix, luminance, contrast, readable, derive, checks, sanitize, apply, loadLocal, saveLocal, isHex };
});
