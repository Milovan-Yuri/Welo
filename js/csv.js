(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Csv = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Parseur CSV minimal (guillemets, virgules et retours à la ligne dans les cellules).
  function parse(text) {
    const rows = [];
    let row = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQuotes) {
        if (c === '"') {
          if (text[i + 1] === '"') { cur += '"'; i++; }
          else inQuotes = false;
        } else cur += c;
      } else if (c === '"') inQuotes = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else if (c !== '\r') cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }

  return { parse };
});
