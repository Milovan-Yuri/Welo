(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Charts = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Graphiques en SVG « texte » : uniquement des nombres et des libellés fixes (aucune donnée saisie),
  // colorés par les variables CSS du thème.
  let uid = 0;
  const f1 = n => (Math.round(n * 10) / 10).toString();
  const finite = v => (Number.isFinite(v) ? v : 0);

  function niceMax(m) {
    if (m <= 4) return 4;
    if (m <= 10) return Math.ceil(m / 2) * 2;
    if (m <= 50) return Math.ceil(m / 5) * 5;
    return Math.ceil(m / 10) * 10;
  }

  // Courbe lissée (Catmull-Rom → Bézier), bornée pour ne jamais sortir du cadre
  function smooth(pts, lo, hi) {
    if (pts.length < 2) return '';
    const cl = y => Math.max(lo, Math.min(hi, y));
    let d = 'M' + f1(pts[0][0]) + ',' + f1(pts[0][1]);
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      d += ' C' + f1(p1[0] + (p2[0] - p0[0]) / 6) + ',' + f1(cl(p1[1] + (p2[1] - p0[1]) / 6)) + ' ' +
        f1(p2[0] - (p3[0] - p1[0]) / 6) + ',' + f1(cl(p2[1] - (p3[1] - p1[1]) / 6)) + ' ' + f1(p2[0]) + ',' + f1(p2[1]);
    }
    return d;
  }

  // series : [{ values:[…], style:'main'|'ghost' }] ; labels : une étiquette par point
  function areaChart(o) {
    const W = 560, H = 210, L = 30, R = 12, T = 12, B = 26;
    const series = o.series || [];
    const labels = o.labels || [];
    const n = Math.max(labels.length, ...series.map(s => s.values.length), 1);
    const all = [].concat(...series.map(s => s.values.map(finite)));
    const yMax = niceMax(Math.max(0, ...all));
    const x = i => L + (n === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1));
    const y = v => T + (H - T - B) * (1 - finite(v) / yMax);
    const id = 'ag' + (++uid);
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + (o.title || 'Graphique') + '" xmlns="http://www.w3.org/2000/svg">';
    s += '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--accent);stop-opacity:.22"/><stop offset="1" style="stop-color:var(--accent);stop-opacity:0"/></linearGradient></defs>';
    for (let k = 0; k <= 4; k++) {
      const gy = T + ((H - T - B) * k) / 4;
      s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + f1(gy) + '" y2="' + f1(gy) + '" style="stroke:var(--line)" stroke-width="1"/>';
      s += '<text x="' + (L - 6) + '" y="' + f1(gy + 4) + '" text-anchor="end" font-size="10" style="fill:var(--muted)">' + f1(yMax * (1 - k / 4)) + '</text>';
    }
    labels.forEach((l, i) => { s += '<text x="' + f1(x(i)) + '" y="' + (H - 7) + '" text-anchor="middle" font-size="10" style="fill:var(--muted)">' + l + '</text>'; });
    series.slice().reverse().forEach(se => {
      const pts = se.values.map((v, i) => [x(i), y(v)]);
      if (pts.length < 2) return;
      const d = smooth(pts, T, H - B);
      if (se.style === 'ghost') {
        s += '<path d="' + d + '" fill="none" style="stroke:var(--sage)" stroke-width="2" stroke-dasharray="4 4" stroke-linecap="round"/>';
      } else {
        s += '<path d="' + d + ' L' + f1(pts[pts.length - 1][0]) + ',' + (H - B) + ' L' + f1(pts[0][0]) + ',' + (H - B) + ' Z" fill="url(#' + id + ')"/>';
        s += '<path d="' + d + '" fill="none" style="stroke:var(--accent)" stroke-width="2.6" stroke-linecap="round"/>';
        if (o.highlight != null && pts[o.highlight]) {
          s += '<circle cx="' + f1(pts[o.highlight][0]) + '" cy="' + f1(pts[o.highlight][1]) + '" r="5" style="fill:var(--panel);stroke:var(--accent)" stroke-width="2.6"/>';
        }
      }
    });
    return s + '</svg>';
  }

  // Jauge en demi-cercle ; pct peut dépasser 100 (l'arc est plafonné, le texte non)
  function gauge(pct, caption) {
    const has = pct != null && Number.isFinite(pct);
    const p = has ? Math.max(0, Math.min(100, pct)) : 0;
    const d = 'M20,100 A80,80 0 0 1 180,100';
    return '<svg viewBox="0 0 200 118" role="img" aria-label="' + (has ? Math.round(pct) + ' pour cent' : 'sans donnée') + '" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="' + d + '" fill="none" style="stroke:var(--sand-soft)" stroke-width="18" stroke-linecap="round"/>' +
      (p > 0 ? '<path d="' + d + '" fill="none" style="stroke:var(--accent)" stroke-width="18" stroke-linecap="round" pathLength="100" stroke-dasharray="' + f1(p) + ' 100"/>' : '') +
      '<text x="100" y="96" text-anchor="middle" font-size="30" font-weight="700" style="fill:var(--fg)">' + (has ? Math.round(pct) + '%' : '—') + '</text>' +
      (caption ? '<text x="100" y="114" text-anchor="middle" font-size="10" style="fill:var(--muted)">' + caption + '</text>' : '') + '</svg>';
  }

  function sparkline(values, color) {
    const W = 96, H = 36, v = values.map(finite);
    const m = Math.max(1, ...v);
    const pts = v.map((a, i) => [4 + (v.length === 1 ? (W - 8) / 2 : (i * (W - 8)) / (v.length - 1)), H - 4 - (H - 8) * (a / m)]);
    const st = color ? 'stroke:' + color : 'stroke:currentColor';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">' +
      (pts.length > 1 ? '<path d="' + smooth(pts, 2, H - 2) + '" fill="none" style="' + st + '" stroke-width="2.4" stroke-linecap="round"/>' : '') + '</svg>';
  }

  function miniBars(values) {
    const W = 96, H = 36, v = values.map(finite), m = Math.max(1, ...v);
    const bw = Math.max(3, Math.min(8, (W - (v.length - 1) * 5) / v.length));
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">';
    v.forEach((a, i) => {
      const h = Math.max(3, (H - 4) * (a / m));
      s += '<rect x="' + f1(i * (bw + 5)) + '" y="' + f1(H - h) + '" width="' + f1(bw) + '" height="' + f1(h) + '" rx="2" style="fill:' + (i === v.length - 1 ? 'var(--accent)' : 'var(--sage)') + '"/>';
    });
    return s + '</svg>';
  }

  return { areaChart, gauge, sparkline, miniBars, niceMax };
});
