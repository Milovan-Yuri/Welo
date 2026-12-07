(function () {
  'use strict';
  const { Store, MemoryPersistence } = window.Store;

  const TYPES = Projection.TYPES;
  const app = {
    store: null, today: Dates.today(), importSources: { calendars: {} }, importPlan: null, sim: null,
    auth: null, vault: null, backend: null, syncing: false, filter: '', q: '', calMode: 'month', themeDraft: null
  };

  // ---------- utilitaires ----------
  function h(tag, attrs) {
    const el = document.createElement(tag);
    for (const k in (attrs || {})) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    const add = kid => {
      if (kid == null || kid === false) return;
      if (Array.isArray(kid)) kid.forEach(add);
      else el.appendChild(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    };
    for (let i = 2; i < arguments.length; i++) add(arguments[i]);
    return el;
  }
  // Fragments SVG internes (nombres et libellés fixes uniquement, jamais de saisie utilisateur)
  function raw(html, cls) { const d = document.createElement('div'); if (cls) d.className = cls; d.innerHTML = html; return d; }
  const fmt = n => (n == null ? '' : String(Math.round(n * 100) / 100).replace('.', ','));
  const signed = n => (n > 0 ? '+' : '') + fmt(n);
  const byMat = (a, b) => a.matricule - b.matricule;
  const todayIso = () => Dates.iso(app.today);
  const initials = name => String(name).trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase();
  const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const MON3 = ['jan', 'fév', 'mar', 'avr', 'mai', 'juin', 'juil', 'août', 'sep', 'oct', 'nov', 'déc'];
  const WD = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

  function toast(text, bad) {
    const t = h('div', { class: 'toast' + (bad ? ' bad' : '') }, text);
    document.getElementById('toasts').appendChild(t);
    setTimeout(() => t.remove(), bad ? 7000 : 3500);
  }
  function guard(fn) {
    return async (...a) => { try { await fn(...a); } catch (e) { console.warn(e); toast(e.message || String(e), true); } };
  }
  const field = (label, input) => h('div', null, h('label', null, label), input);
  function table(heads, rows) {
    return h('table', null,
      h('thead', null, h('tr', null, heads.map(x => h('th', { class: x.n ? 'n' : '' }, x.t || x)))),
      h('tbody', null, rows));
  }
  function seg(options, value, onPick, label) {
    return h('div', { class: 'seg', role: 'group', 'aria-label': label || '' },
      options.map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(k === value), onclick: () => onPick(k) }, l)));
  }
  function bySwitch(label, checked, onChange) {
    const i = h('input', { type: 'checkbox', checked, onchange: e => onChange(e.target.checked) });
    return h('label', { class: 'switch' }, i, label);
  }

  // ---------- icônes ----------
  const ICONS = {
    home: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    id: '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.4-1.6 1.6-2.4 3-2.4s2.6.8 3 2.4M14.5 10h4M14.5 13.5h3"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><circle cx="17.5" cy="9" r="2.5"/><path d="M17 14.2c2.6.2 4.5 2 4.5 4.8"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    swap: '<path d="M7 7h12l-3-3M17 17H5l3 3"/>',
    cash: '<rect x="2.5" y="7" width="19" height="11" rx="2.5"/><circle cx="12" cy="12.5" r="2.5"/><path d="M6 10v5M18 10v5"/>',
    wallet: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16 14.5h2"/>',
    import: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
    rules: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    journal: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>'
  };
  const icon = n => '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[n] + '</svg>';

  // ---------- routage ----------
  const NAV = [['home', 'Accueil', 'home'], ['staff', 'Salariés', 'id'], ['employees', 'Résumé congés', 'users'], ['movements', 'Mouvements', 'swap'], ['calendar', 'Calendrier', 'calendar'], ['payroll', 'Navette de paie', 'wallet'], ['cash', 'Caisse', 'cash'], ['import', 'Import initial', 'import'], ['rules', 'Règles & fériés', 'rules'], ['journal', 'Journal', 'journal'], ['settings', 'Paramètres', 'settings']];
  function route() {
    const m = (location.hash || '#/home').replace(/^#\//, '').split('/');
    const name = m[0] === 'sync' ? 'settings' : (m[0] || 'home');
    return { name, param: m[1] ? decodeURIComponent(m[1]) : null };
  }
  function go(path) { location.hash = '#/' + path; }

  function fillNav(el, active, unread) {
    el.innerHTML = '';
    for (const [k, label, ic] of NAV) {
      const on = active === k || (k === 'employees' && active === 'employee');
      const a = h('a', { href: '#/' + k, class: 'nav-a' + (on ? ' on' : ''), 'data-label': label, 'aria-label': label, title: label, 'aria-current': on ? 'page' : null });
      a.innerHTML = icon(ic) + (k === 'settings' && unread ? '<span class="badge">' + unread + '</span>' : '');
      el.appendChild(a);
    }
  }

  function render() {
    const r = route();
    // Un thème en cours d'essai ne doit pas déborder hors de l'écran Paramètres
    if (r.name !== 'settings' && app.themeDraft) { Theme.apply(savedTheme()); app.themeDraft = null; }
    const unread = app.store.meta.notifications.filter(n => !n.read).length;
    fillNav(document.getElementById('nav'), r.name, unread);
    fillNav(document.getElementById('dock'), r.name, unread);
    document.getElementById('bellDot').hidden = !unread;
    const first = (app.store.meta.author || '').trim().split(/\s+/)[0];
    document.getElementById('hello').textContent = 'Bonjour' + (first ? ', ' + first : '');
    document.getElementById('helloSub').textContent = 'Suivi des congés et absences · ' + new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
    const ss = document.getElementById('syncState');
    ss.className = 'sync-state' + (app.vault ? ' on' : '');
    ss.title = app.vault ? 'Drive connecté' + (app.store.meta.lastSync ? ' · ' + app.store.meta.lastSync.slice(0, 16).replace('T', ' ') : '') : 'Données locales uniquement';

    const main = document.getElementById('main');
    const views = { home: viewHome, staff: viewStaff, employees: viewEmployees, employee: viewEmployee, calendar: viewCalendar, payroll: viewPayroll, cash: viewCash, movements: viewMovements, import: viewImport, rules: viewRules, journal: viewJournal, settings: viewSettings };
    let node;
    try { node = (views[r.name] || viewHome)(r.param); }
    catch (e) { console.error(e); node = h('div', { class: 'card' }, h('div', { class: 'alert bad' }, 'Erreur d\'affichage : ' + e.message)); }
    const keep = document.activeElement && document.activeElement.id;
    main.innerHTML = '';
    main.appendChild(node);
    if (keep && keep !== 'search') { const el = document.getElementById(keep); if (el) el.focus(); }
  }

  // ---------- données dérivées ----------
  function employeesInfo() {
    const st = app.store.state();
    return Array.from(st.employees.values()).sort(byMat).map(e => {
      const yr = Projection.yearRows(st, e.id, app.today);
      const hire = e.hire ? Dates.parse(e.hire) : null;
      const active = Projection.isActive(e, st.settings, todayIso());
      const future = !!(hire && hire > app.today);
      return { e, yr, cur: yr.current, active, future, former: !active && !future };
    });
  }
  function cpByMonth(st, year) {
    const arr = new Array(12).fill(0);
    for (const a of st.absences.values()) {
      if (!Projection.isValid(a) || !TYPES[a.type] || !TYPES[a.type].deducts) continue;
      const half = new Set(a.half || []);
      for (const d of a.dates) if (d.slice(0, 4) === String(year)) arr[+d.slice(5, 7) - 1] += half.has(d) ? 0.5 : 1;
    }
    return arr.map(Dates.round2);
  }
  function absentByDate(st) {
    const m = new Map();
    for (const a of st.absences.values()) {
      if (!Projection.isValid(a)) continue;
      for (const d of a.dates) { if (!m.has(d)) m.set(d, new Set()); m.get(d).add(a.empId); }
    }
    return m;
  }
  function lastBackupAge() {
    const lb = app.store.meta.lastBackup;
    if (!lb) return null;
    return Math.floor((Date.now() - new Date(lb).getTime()) / 86400000);
  }
  function exportJournal() {
    const blob = new Blob([JSON.stringify(app.store.events)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'conges-journal-' + todayIso() + '.json' });
    document.body.appendChild(a); a.click(); a.remove();
    app.store.meta.lastBackup = new Date().toISOString();
    app.store.saveMeta();
    toast('Sauvegarde exportée');
    render();
  }

  // ---------- accueil (tableau de bord) ----------
  // Volet « Absences » du tableau de bord : aujourd'hui, ce mois par type, prochaines absences
  function absencesVolet(st, abs) {
    const today = todayIso(), m0 = today.slice(0, 7);
    const names = Array.from(abs.get(today) || []).map(id => st.employees.get(id)).filter(Boolean);
    const byType = {};
    for (const a of st.absences.values()) {
      if (!Projection.isValid(a) || !st.employees.has(a.empId)) continue;
      const n = a.dates.filter(d => d.slice(0, 7) === m0).length;
      if (n) byType[a.type] = (byType[a.type] || 0) + (a.days && a.dates.length ? Dates.round2(a.days * n / a.dates.length) : n);
    }
    const types = Object.keys(byType).sort((p, q) => byType[q] - byType[p]);
    return h('div', null,
      h('div', { class: 'list-row' }, h('div', null, h('b', null, 'Aujourd\'hui'), h('small', null, names.length ? names.map(e => e.name).join(', ') : 'Personne n\'est absent')), h('span', { class: 'pill-chip' }, names.length)),
      h('p', { class: 'muted', style: 'margin:10px 0 4px' }, 'Ce mois-ci par type (jours)'),
      types.length ? types.map(k => h('div', { class: 'list-row' }, h('div', null, h('b', null, TYPES[k].label)), h('span', { class: 'pill-chip' }, fmt(byType[k])))) : h('div', { class: 'muted' }, 'Aucune absence ce mois-ci.'),
      h('div', { class: 'actions' }, h('button', { class: 'small', onclick: () => go('movements') }, 'Détail des mouvements'), h('button', { class: 'small', onclick: () => go('calendar') }, 'Calendrier')));
  }

  // Volet « Caisse » du tableau de bord
  function cashVolet(st) {
    const all = cashRows(st);
    if (!all.length) return h('div', null, h('div', { class: 'muted' }, 'Aucun mouvement de caisse. Importez le journal ou saisissez un premier mouvement.'), h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: () => go('cash') }, 'Ouvrir la caisse')));
    const m = Cash.summary(all, todayIso().slice(0, 7) + '-01', todayIso());
    const lastCheck = Array.from(st.cashChecks.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1))[0];
    return h('div', null,
      h('div', { class: 'list-row' }, h('div', null, h('b', null, 'Solde'), h('small', null, 'après ' + Dates.fr(all[all.length - 1].date))), h('b', null, money(all[all.length - 1].balance))),
      h('div', { class: 'list-row' }, h('div', null, h('b', null, 'Ce mois'), h('small', null, 'entrées ' + money(m.in) + ' · sorties ' + money(m.out))), h('span', { class: 'pill-chip' }, (m.net > 0 ? '+' : '') + money(m.net))),
      h('div', { class: 'list-row' }, h('div', null, h('b', null, 'Dernier contrôle'), h('small', null, lastCheck ? Dates.fr(lastCheck[0]) + ' · écart ' + money(lastCheck[1].diff) : 'Aucun contrôle enregistré')), null),
      h('p', { class: 'muted', style: 'margin:10px 0 4px' }, 'Derniers mouvements'),
      all.slice(-4).reverse().map(r => h('div', { class: 'list-row' }, h('div', null, h('b', null, r.type + (r.supplier ? ' · ' + r.supplier : '')), h('small', null, Dates.fr(r.date) + (r.detail ? ' · ' + r.detail : ''))), h('span', { class: 'pill-chip ' + (r.amount < 0 ? 'neg' : 'pos') }, money(r.amount)))),
      h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: () => go('cash') }, 'Ouvrir la caisse')));
  }

  function viewHome() {
    const st = app.store.state();
    const info = employeesInfo();
    if (!info.length) {
      return h('div', null,
        h('div', { class: 'card' }, h('h2', null, 'Pour démarrer'),
          h('p', null, 'Le portail est vide. Faites un import initial de vos feuilles Google Sheets (liste du personnel, reliquats, calendriers de congés) : le suivi se fera ensuite directement ici, en corrigeant ou en ajoutant les informations au fil de l\'eau.'),
          h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: () => go('import') }, 'Faire l\'import initial'),
            h('button', { onclick: () => go('employees') }, 'Saisir un salarié à la main'))));
    }
    const active = info.filter(x => x.active);
    const sum = f => Dates.round2(active.reduce((s, x) => s + (x.cur && x.cur.started ? f(x.cur) : 0), 0));
    const y = app.today.getUTCFullYear(), mo = app.today.getUTCMonth();
    const cur = cpByMonth(st, y), prev = cpByMonth(st, y - 1);
    const abs = absentByDate(st);
    const next14 = Array.from({ length: 14 }, (_, i) => (abs.get(Dates.iso(Dates.addDays(app.today, i))) || new Set()).size);
    const last6 = [];
    for (let i = 5; i >= 0; i--) { const mm = mo - i; last6.push(mm >= 0 ? cur[mm] : prev[mm + 12]); }
    const absentToday = abs.get(todayIso()) ? abs.get(todayIso()).size : 0;

    const acquis = sum(c => c.acquis), pris = sum(c => c.prisAjd);
    const pct = acquis > 0 ? Math.round(pris / acquis * 100) : null;

    const upcoming = [];
    const in30 = Dates.iso(Dates.addDays(app.today, 30));
    for (const a of st.absences.values()) {
      if (!Projection.isValid(a)) continue;
      const emp = st.employees.get(a.empId);
      const next = emp ? a.dates.filter(d => d > todayIso() && d <= in30) : [];
      if (next.length) upcoming.push({ date: next[0], emp, a, n: next.length });
    }
    upcoming.sort((p, q) => (p.date < q.date ? -1 : 1));

    const alerts = [];
    const age = lastBackupAge();
    if (age === null || age > 7) alerts.push({ t: age === null ? 'Aucune sauvegarde du journal n\'a encore été faite.' : 'Dernière sauvegarde il y a ' + age + ' jours.', cls: 'bad', act: 'Sauvegarder' });
    for (const x of info) {
      if (!x.cur || !x.cur.started) { if (!x.active && x.e.hire) alerts.push({ t: x.e.name + ' : entre le ' + Dates.fr(x.e.hire), cls: 'ok' }); continue; }
      if (x.cur.soldeAjd < 0) alerts.push({ t: x.e.name + ' : solde négatif (' + fmt(x.cur.soldeAjd) + ' j)', cls: 'bad' });
      else if (x.cur.soldeAjd > st.settings.highBalance) alerts.push({ t: x.e.name + ' : solde élevé (' + fmt(x.cur.soldeAjd) + ' j)', cls: '' });
      x.yr.warnings.forEach(w => alerts.push({ t: x.e.name + ' : ' + w, cls: '' }));
    }
    const top = active.filter(x => x.cur && x.cur.started).sort((p, q) => q.cur.soldeAjd - p.cur.soldeAjd).slice(0, 5);
    const topMax = Math.max(st.settings.highBalance, ...top.map(x => x.cur.soldeAjd), 1);
    const notifs = app.store.meta.notifications.filter(n => !n.read);

    return h('div', null,
      h('div', { class: 'dash' },
        h('div', { class: 'tile s3' }, h('div', null, h('div', { class: 'lbl' }, 'Jours pris en ' + MONTHS[mo]), h('div', { class: 'val' }, fmt(cur[mo]))), raw(Charts.miniBars(last6))),
        h('div', { class: 'tile s3' }, h('div', null, h('div', { class: 'lbl' }, 'Salariés en poste'), h('div', { class: 'val' }, active.length)), raw(icon('users'), 'ico')),
        h('div', { class: 'tile s3' }, h('div', null, h('div', { class: 'lbl' }, 'Jours restants (cumul)'), h('div', { class: 'val' }, fmt(sum(c => c.soldeAjd)))), raw(icon('calendar'), 'ico')),
        h('div', { class: 'tile grad s3' }, h('div', null, h('div', { class: 'lbl' }, 'Absents aujourd\'hui'), h('div', { class: 'val' }, absentToday)), raw(Charts.sparkline(next14))),

        h('div', { class: 'card s6' }, h('div', { class: 'top', style: 'margin-bottom:6px' }, h('div', null, h('h2', { style: 'margin:0' }, 'Congés pris par mois'), h('span', { class: 'muted' }, fmt(cur.reduce((s, v) => s + v, 0)) + ' j en ' + y + ' · ' + fmt(prev.reduce((s, v) => s + v, 0)) + ' j en ' + (y - 1))),
          h('span', { class: 'muted' }, '━ ' + y + '   ┅ ' + (y - 1))),
          raw(Charts.areaChart({ title: 'Congés pris par mois', labels: MON3, series: [{ values: cur }, { values: prev, style: 'ghost' }], highlight: mo }), 'chartbox')),
        h('div', { class: 'card s3' }, h('h2', null, 'Consommation des congés'), raw(Charts.gauge(pct, fmt(pris) + ' j pris sur ' + fmt(acquis) + ' acquis'), 'gaugebox'),
          h('p', { class: 'muted', style: 'text-align:center;margin:8px 0 0' }, 'Jours pris / droits acquis en ' + y)),
        h('div', { class: 'card s3' }, h('h2', null, 'Prochains congés'),
          upcoming.length ? upcoming.slice(0, 5).map(u => h('div', { class: 'list-row' }, h('div', null, h('b', null, u.emp.name), h('small', null, TYPES[u.a.type].label + ' · ' + Dates.fr(u.date))), h('span', { class: 'pill-chip' }, u.n + ' j')))
            : h('div', { class: 'muted' }, 'Aucune absence dans les 30 jours.')),

        h('div', { class: 'card s4' }, h('h2', null, 'Points d\'attention'),
          alerts.length ? alerts.slice(0, 6).map(a => h('div', { class: 'alert ' + a.cls }, a.t, a.act ? [' ', h('button', { class: 'small', onclick: exportJournal }, a.act)] : null)) : h('div', { class: 'muted' }, 'Rien à signaler.'),
          h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: () => go('employees') }, 'Voir les salariés'))),
        h('div', { class: 'card s4' }, h('h2', null, 'Soldes les plus élevés'),
          top.map(x => h('div', { class: 'bar-row' }, h('div', { class: 'meta' }, h('span', null, x.e.name), h('b', null, fmt(x.cur.soldeAjd) + ' j')),
            h('div', { class: 'progress' + (x.cur.soldeAjd > st.settings.highBalance ? ' warn' : '') }, h('i', { style: 'width:' + Math.max(2, Math.min(100, x.cur.soldeAjd / topMax * 100)) + '%' }))))),
        h('div', { class: 'card s6' }, h('h2', null, 'Absences'), absencesVolet(st, abs)),
        h('div', { class: 'card s6' }, h('h2', null, 'Caisse'), cashVolet(st)),
        h('div', { class: 'card s4' }, h('h2', null, 'Notifications'),
          notifs.length ? [notifs.slice(0, 4).map(n => h('div', { class: 'alert' }, n.text)),
            h('div', { class: 'actions' }, h('button', { class: 'small', onclick: () => { app.store.meta.notifications.forEach(n => { n.read = true; }); app.store.saveMeta(); render(); } }, 'Tout marquer comme lu'))]
            : h('div', { class: 'muted' }, 'Aucune notification.'),
          h('p', { class: 'muted', style: 'margin-top:14px' }, 'Sauvegarde : ' + (app.store.meta.lastBackup ? Dates.fr(app.store.meta.lastBackup.slice(0, 10)) : 'jamais')),
          h('div', { class: 'actions', style: 'margin-top:4px' }, h('button', { onclick: exportJournal }, 'Exporter une sauvegarde')))));
  }

  // ---------- salariés ----------
  function viewEmployees() {
    const st = app.store.state();
    let info = employeesInfo();
    const nFormer = info.filter(x => x.former).length;
    if (!app.showFormer) info = info.filter(x => !x.former);
    const q = Match.normName(app.q || '');
    if (q) info = info.filter(x => Match.normName(x.e.name).includes(q) || String(x.e.matricule) === q);
    const years = [];
    const histYears = Array.from(new Set(employeesInfo().flatMap(x => Object.keys(x.e.history || {})).map(Number))).filter(y => y < st.settings.startYear).sort();
    histYears.forEach(y => years.push(y));
    for (let y = st.settings.startYear; y <= app.today.getUTCFullYear(); y++) years.push(y);
    const body = info.map(x => h('tr', { class: 'click', onclick: () => go('employee/' + encodeURIComponent(x.e.id)) },
      h('td', { class: 'n' }, x.e.matricule),
      h('td', null, h('span', { class: 'avatar' }, initials(x.e.name)), x.e.name, x.future ? h('span', { class: 'chip' }, 'pas encore entré') : x.former ? h('span', { class: 'chip' }, 'sorti') : null),
      h('td', null, Dates.fr(x.e.hire)),
      years.map(y => { if (y < st.settings.startYear) { const hv = (x.e.history || {})[y]; return hv ? h('td', { class: 'n muted', title: y + ' : ' + fmt(hv.pris) + ' j pris, reliquat fin d\'année ' + fmt(hv.reliq) + ' j' }, (hv.pris != null ? fmt(hv.pris) : '—') + ' / ' + (hv.reliq != null ? fmt(hv.reliq) : '—')) : h('td', { class: 'n muted' }, '—'); }
        const r = x.yr.rows.find(r => r.year === y); return r && r.started ? h('td', { class: 'n' }, fmt(r.droit) + ' / ' + fmt(r.pris)) : h('td', { class: 'n muted' }, '—'); }),
      h('td', { class: 'n ' + (x.cur && x.cur.soldeAjd < 0 ? 'neg' : 'pos') }, h('b', null, x.cur && x.cur.started ? fmt(x.cur.soldeAjd) : '—')),
      (rc => h('td', { class: 'n ' + (rc.due || rc.taken ? '' : 'muted'), title: rc.due || rc.taken ? rc.due + ' j fériés travaillés, ' + rc.taken + ' j récupérés' : 'Aucune récupération' }, rc.due || rc.taken ? signed(rc.balance) : '—'))(Projection.recupBalance(st, x.e.id))));
    const heads = [{ t: 'Mat.', n: true }, 'Salarié', 'Entrée', ...years.map(y => ({ t: String(y), n: true })), { t: 'Solde', n: true }, { t: 'Récup', n: true }];
    return h('div', null,
      h('div', { class: 'top' }, h('div', null, h('h1', null, 'Résumé congés'), h('p', { class: 'sub' }, 'Triés par matricule · depuis ' + st.settings.startYear + ' : droit acquis / jours pris · avant : jours pris / reliquat fin d\'année (feuille de calcul brut) · solde à ce jour')),
        h('div', { class: 'actions', style: 'margin-top:0;align-items:center' },
          nFormer ? bySwitch('Afficher les anciens (' + nFormer + ')', !!app.showFormer, v => { app.showFormer = v; render(); }) : null,
          h('button', { class: 'primary', onclick: () => go('staff') }, 'Fiches salariés'))),
      q ? h('div', { class: 'alert ok' }, info.length + ' résultat(s) pour « ' + app.q + ' » ', h('button', { class: 'small', onclick: () => { app.q = ''; document.getElementById('search').value = ''; render(); } }, 'Effacer')) : null,
      h('div', { class: 'card' }, info.length ? table(heads, body) : h('div', { class: 'muted' }, q ? 'Aucun salarié ne correspond.' : 'Aucun salarié. Faites l\'import initial ou créez une fiche dans « Salariés ».')));
  }

  function employeeForm(emp) {
    const f = {
      mat: h('input', { type: 'number', value: emp ? emp.matricule : '', disabled: !!emp }),
      name: h('input', { value: emp ? emp.name : '' }),
      hire: h('input', { type: 'date', value: emp ? emp.hire : '' }),
      exit: h('input', { type: 'date', value: emp && emp.exit ? emp.exit : '' }),
      reason: h('input', { placeholder: emp ? 'Motif de la modification (facultatif)' : 'Motif (facultatif)' })
    };
    return h('div', { class: 'card' }, h('h2', null, emp ? 'Modifier la fiche' : 'Nouveau salarié'),
      h('div', { class: 'row' }, field('Matricule', f.mat), field('Nom', f.name), field('Date d\'entrée', f.hire), field('Date de sortie (si départ)', f.exit)),
      field('Motif', f.reason),
      h('div', { class: 'actions' },
        h('button', { class: 'primary', onclick: guard(async () => {
          const st = app.store.state();
          const mat = parseInt(f.mat.value, 10);
          if (!emp && !(mat > 0)) throw new Error('Matricule requis');
          let id = emp ? emp.id : 'emp-' + mat;
          const coNew = inp.company ? inp.company.value : '';
          if (!emp && st.employees.has(id)) {
            const other = st.employees.get(id);
            if (!coNew || !other.company || other.company === coNew) throw new Error('Ce matricule existe déjà' + (other.company ? ' dans « ' + other.company + ' »' : '') + ' : choisissez la société si c\'est une autre numérotation');
            id = 'emp-' + coNew.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + mat;
            if (st.employees.has(id)) throw new Error('Ce matricule existe déjà dans cette société');
          }
          if (!f.name.value.trim()) throw new Error('Nom requis');
          if (!f.hire.value) throw new Error('Date d\'entrée requise');
          app.store.append('employee.set', id, { matricule: emp ? emp.matricule : mat, name: f.name.value.trim(), hire: f.hire.value, exit: f.exit.value || null, locked: emp ? true : false, source: emp ? emp.source : 'manual' }, f.reason.value.trim());
          app.newEmp = false; app.editEmp = false;
          toast(emp ? 'Fiche modifiée' : 'Salarié créé');
          if (!emp) go('employee/' + encodeURIComponent(id));
        }) }, 'Enregistrer'),
        h('button', { onclick: () => { app.newEmp = false; app.editEmp = false; render(); } }, 'Annuler')));
  }

  // ---------- fiche salarié ----------
  function absenceDates(start, end, halfStart, halfEnd, type) {
    const st = app.store.state();
    const hol = new Set(st.holidays.keys());
    let dates;
    if (type === 'FTR') { // jour férié travaillé : on garde les jours choisis, y compris le férié
      dates = [];
      for (let t = Dates.parse(start).getTime(); t <= Dates.parse(end).getTime(); t += 86400000) dates.push(Dates.iso(new Date(t)));
    } else dates = Dates.workdaysBetween(start, end, hol);
    const half = [];
    if (halfStart && dates.length && dates[0] === start) half.push(dates[0]);
    if (halfEnd && dates.length && dates[dates.length - 1] === end && !half.includes(end)) half.push(end);
    return { dates, half, days: dates.length - half.length / 2 };
  }

  function absenceForm(emp, abs, pre) {
    const f = {
      type: h('select', null, Object.keys(TYPES).map(k => h('option', { value: k, selected: abs ? abs.type === k : k === 'CP' }, TYPES[k].label))),
      start: h('input', { type: 'date', value: abs ? abs.start : (pre ? pre.start : '') }),
      end: h('input', { type: 'date', value: abs ? abs.end : (pre ? pre.end : '') }),
      hs: h('input', { type: 'checkbox', checked: abs && abs.half && abs.half.includes(abs.start) }),
      he: h('input', { type: 'checkbox', checked: abs && abs.half && abs.half.includes(abs.end) && abs.start !== abs.end }),
      status: h('select', null, h('option', { value: 'valide', selected: !abs || abs.status === 'valide' }, 'Validé (décompté)'), h('option', { value: 'demande', selected: abs && abs.status === 'demande' }, 'Demandé (non décompté)')),
      note: h('input', { value: abs ? abs.note || '' : '', placeholder: 'Commentaire' }),
      hours: h('input', { type: 'number', step: '0.5', min: '0', value: abs && abs.hours ? abs.hours : '', placeholder: 'ex. 2 (un seul jour)' }),
      reason: h('input', { placeholder: abs ? 'Motif de la modification (facultatif)' : 'Motif (facultatif)' })
    };
    const preview = h('div', { class: 'muted' }, '');
    const upd = () => {
      if (f.start.value && f.end.value && f.end.value >= f.start.value) {
        const r = absenceDates(f.start.value, f.end.value, f.hs.checked, f.he.checked, f.type.value);
        preview.textContent = f.type.value === 'FTR' ? fmt(r.days) + ' jour(s) férié(s) travaillé(s) : autant de jours de récupération dus' : f.type.value === 'CP' ? fmt(r.days) + ' jour(s) décompté(s) du solde (lundi-vendredi, hors jours fériés)' : fmt(r.days) + ' jour(s) (lundi-vendredi, hors jours fériés) · ne réduit pas le solde de congés';
      } else preview.textContent = '';
    };
    [f.start, f.end, f.hs, f.he, f.type].forEach(i => i.addEventListener('input', upd));
    upd();
    return h('div', { class: 'card' }, h('h2', null, abs ? 'Modifier le mouvement' : 'Ajouter un mouvement'),
      h('div', { class: 'row' }, field('Type de mouvement', f.type), field('Du', f.start), field('Au (inclus)', f.end), field('Statut', f.status)),
      h('div', { class: 'row check' }, h('label', null, f.hs, 'Demi-journée le premier jour'), h('label', null, f.he, 'Demi-journée le dernier jour')),
      h('div', { class: 'row' }, field('Absence en heures (facultatif, un seul jour)', f.hours), field('Commentaire', f.note), field('Motif', f.reason)),
      preview,
      h('div', { class: 'actions' },
        h('button', { class: 'primary', onclick: guard(async () => {
          const st = app.store.state();
          if (!f.start.value || !f.end.value) throw new Error('Dates requises');
          if (f.end.value < f.start.value) throw new Error('La date de fin précède la date de début');
          if (emp.hire && f.start.value < emp.hire) throw new Error('Le début précède la date d\'entrée (' + Dates.fr(emp.hire) + ')');
          const r = absenceDates(f.start.value, f.end.value, f.hs.checked, f.he.checked, f.type.value);
          const hrs = parseFloat(f.hours.value);
          if (hrs > 0) {
            if (f.start.value !== f.end.value) throw new Error('Une absence en heures porte sur un seul jour : mettez la même date de début et de fin');
            r.half = []; r.days = Dates.round2(hrs / (st.settings.hoursPerDay || 8));
          }
          if (!r.dates.length) throw new Error('Aucun jour ouvré sur cette période' + (f.type.value === 'FTR' ? '' : ' (week-ends et jours fériés exclus)'));
          const taken = new Set();
          for (const a of st.absences.values()) if (a.empId === emp.id && Projection.isValid(a) && (!abs || a.id !== abs.id)) a.dates.forEach(d => taken.add(d));
          const overlap = r.dates.filter(d => taken.has(d));
          if (overlap.length && !confirm(overlap.length + ' jour(s) chevauchent une absence existante (' + Dates.fr(overlap[0]) + '…). Enregistrer quand même ?')) return;
          const id = abs ? abs.id : app.store.newId('abs');
          app.store.append('absence.set', id, {
            empId: emp.id, type: f.type.value, start: r.dates[0], end: r.dates[r.dates.length - 1], dates: r.dates, half: r.half, days: r.days,
            status: f.status.value, source: abs ? abs.source : 'manual', locked: abs ? true : false, note: f.note.value.trim(), hours: hrs > 0 ? hrs : null
          }, f.reason.value.trim());
          const after = Projection.yearRows(app.store.state(), emp.id, app.today).current;
          if (after && after.soldeAjd < 0) toast('Attention : le solde de ' + emp.name + ' devient négatif (' + fmt(after.soldeAjd) + ' j)', true);
          else toast('Absence enregistrée');
          app.absForm = null; render();
        }) }, 'Enregistrer'),
        h('button', { onclick: () => { app.absForm = null; render(); } }, 'Annuler')));
  }

  function viewEmployee(id) {
    const st = app.store.state();
    const emp = st.employees.get(id);
    if (!emp) return h('div', { class: 'card' }, 'Salarié introuvable. ', h('a', { href: '#/employees' }, 'Retour à la liste'));
    const yr = Projection.yearRows(st, id, app.today);
    const led = Projection.ledger(st, id, app.today);
    const abs = Array.from(st.absences.values()).filter(a => a.empId === id && a.status !== 'annule' && !a.cancelled).sort((a, b) => (a.start < b.start ? 1 : -1));
    const adjs = Array.from(st.adjustments.values()).filter(a => a.empId === id && !a.voided).sort((a, b) => (a.date < b.date ? 1 : -1));
    const op = st.openings.get(id);
    const cur = yr.current;
    const hire = emp.hire ? Dates.parse(emp.hire) : null;
    const seniority = hire && hire <= app.today ? Dates.fullYears(hire, app.today) : null;

    const hist = emp.history || {};
    const histRows = Object.keys(hist).map(Number).filter(y => y < st.settings.startYear).sort().map(y => h('tr', { class: 'muted' },
      h('td', null, y), h('td', { class: 'n' }, ''), h('td', { class: 'n' }, ''), h('td', { class: 'n' }, ''), h('td', { class: 'n' }, hist[y].pris != null ? fmt(hist[y].pris) : '—'), h('td', { class: 'n' }, ''),
      h('td', { class: 'n' }, hist[y].reliq != null ? fmt(hist[y].reliq) : '—'), h('td', { class: 'n' }, 'feuille calcul brut')));
    const yearsTable = table(['Année', { t: 'Report', n: true }, { t: 'Droit', n: true }, { t: 'Ajust.', n: true }, { t: 'Pris', n: true }, { t: 'Planifié', n: true }, { t: 'Solde fin d\'année', n: true }, { t: 'Autres absences', n: true }],
      histRows.concat(yr.rows.map(r => r.started
        ? h('tr', null, h('td', null, r.year), h('td', { class: 'n' }, fmt(r.report), r.expired ? h('span', { class: 'muted', title: 'Report expiré (art. 240)' }, ' (−' + fmt(r.expired) + ')') : null), h('td', { class: 'n' }, fmt(r.droit), r.annualRate ? h('span', { class: 'muted' }, ' (' + fmt(r.annualRate) + ' j/an)') : null), h('td', { class: 'n' }, r.adj ? signed(r.adj) : ''), h('td', { class: 'n' }, fmt(r.pris)), h('td', { class: 'n muted' }, r.planifie ? fmt(r.planifie) : ''), h('td', { class: 'n' }, h('b', null, fmt(r.solde))),
          h('td', { class: 'n muted' }, Object.keys(r.byType).filter(k => !TYPES[k].deducts).map(k => TYPES[k].label + ' ' + fmt(r.byType[k])).join(', ')))
        : h('tr', { class: 'muted' }, h('td', null, r.year), h('td', { colspan: 7 }, 'Pas encore entré')))));

    const ledgerByYear = {};
    led.forEach(l => { const y = l.date.slice(0, 4); (ledgerByYear[y] = ledgerByYear[y] || []).push(l); });
    const ledgerView = Object.keys(ledgerByYear).sort().reverse().map((y, i) => h('details', { open: i === 0 }, h('summary', null, y + ' — solde en fin de période : ' + fmt(ledgerByYear[y][ledgerByYear[y].length - 1].balance) + ' j'),
      table(['Date', 'Mouvement', { t: 'Variation', n: true }, { t: 'Solde', n: true }], ledgerByYear[y].map(l => h('tr', null, h('td', null, Dates.fr(l.date)), h('td', null, l.label), h('td', { class: 'n ' + (l.delta < 0 ? 'neg' : l.delta > 0 ? 'pos' : 'muted') }, l.delta ? signed(l.delta) : '0'), h('td', { class: 'n' }, fmt(l.balance)))))));

    const adjF = { date: h('input', { type: 'date', value: todayIso() }), days: h('input', { type: 'number', step: '0.25', placeholder: 'ex. +2 ou -1,5' }), reason: h('input', { placeholder: 'Motif (facultatif)' }) };
    const opF = { days: h('input', { type: 'number', step: '0.25', value: op ? op.days : '' }), reason: h('input', { placeholder: 'Motif (facultatif)' }) };
    const af = app.absForm;

    return h('div', null,
      h('div', { class: 'top' }, h('div', null, h('p', { class: 'sub', style: 'margin-bottom:10px' }, h('a', { href: '#/employees' }, '← Résumé congés')),
        h('div', { class: 'profile' }, h('span', { class: 'avatar lg' }, initials(emp.name)),
          h('div', null, h('h1', null, emp.name), h('div', { class: 'muted' }, 'Matricule ' + emp.matricule + ' · entrée le ' + Dates.fr(emp.hire) + (emp.exit ? ' · sortie le ' + Dates.fr(emp.exit) : '')),
            h('div', { style: 'margin-top:6px' }, seniority != null ? h('span', { class: 'pill-chip' }, seniority + (seniority > 1 ? ' ans' : ' an') + ' d\'ancienneté') : null, emp.locked ? h('span', { class: 'chip lock' }, 'fiche corrigée dans le portail') : null)))),
        h('div', { class: 'actions', style: 'margin-top:0' }, h('button', { onclick: () => go('staff/' + encodeURIComponent(emp.id)) }, 'Fiche salarié'),
          h('button', { onclick: () => { app.editEmp = !app.editEmp; render(); } }, 'Dates d\'entrée / sortie'),
          h('button', { class: 'primary', onclick: () => { app.absForm = { new: true }; render(); } }, '+ Mouvement'))),
      app.editEmp ? employeeForm(emp) : null,
      h('div', { class: 'grid' },
        h('div', { class: 'kpi' }, h('b', { class: cur && cur.soldeAjd < 0 ? 'neg' : '' }, cur && cur.started ? fmt(cur.soldeAjd) : '—'), h('span', null, 'jours restants à ce jour')),
        h('div', { class: 'kpi' }, h('b', null, cur && cur.started ? fmt(cur.acquis) : '—'), h('span', null, 'acquis en ' + app.today.getUTCFullYear() + ' (à ce jour)')),
        h('div', { class: 'kpi' }, h('b', null, cur && cur.started ? fmt(cur.prisAjd) : '—'), h('span', null, 'pris en ' + app.today.getUTCFullYear())),
        h('div', { class: 'kpi' }, h('b', null, cur && cur.started ? fmt(cur.planifie) : '—'), h('span', null, 'planifiés (à venir)')),
        (rc => rc.due || rc.taken ? h('div', { class: 'kpi' }, h('b', null, signed(rc.balance)), h('span', null, 'récup à prendre (' + fmt(rc.due) + ' dus, ' + fmt(rc.taken) + ' pris)')) : null)(Projection.recupBalance(st, id))),
      yr.warnings.map(w => h('div', { class: 'alert' }, w)),
      af ? absenceForm(emp, af.abs, af.prefill) : null,
      h('div', { class: 'card' }, h('h2', null, 'Historique congés'),
        hist && Object.keys(hist).length ? h('p', { class: 'muted' }, 'Années en grisé : reprises telles quelles de la feuille de calcul brut (non recalculées) ; le reliquat de fin ' + (st.settings.startYear - 1) + ' sert de point de départ au calcul.') : null,
        yearsTable),
      h('div', { class: 'card' }, h('h2', null, 'Détail des mouvements'),
        abs.length ? table(['Type', 'Période', { t: 'Jours', n: true }, 'Origine', ''], abs.map(a => h('tr', null,
          h('td', null, TYPES[a.type].label, a.status === 'demande' ? h('span', { class: 'chip lock' }, 'demandé') : null),
          h('td', null, Dates.fr(a.start) + (a.end !== a.start ? ' → ' + Dates.fr(a.end) : ''), a.note ? h('div', { class: 'muted' }, a.note) : null),
          h('td', { class: 'n' }, fmt(a.days), a.hours ? h('span', { class: 'muted' }, ' (' + fmt(a.hours) + ' h)') : null),
          h('td', null, a.source === 'import' ? h('span', { class: 'chip import' }, 'import') : h('span', { class: 'chip' }, 'manuel'), a.locked && a.source === 'import' ? h('span', { class: 'chip lock' }, 'corrigé') : null),
          h('td', { class: 'n' }, h('button', { class: 'small', onclick: () => { app.absForm = { abs: a }; render(); window.scrollTo(0, 0); } }, 'Modifier'), ' ',
            h('button', { class: 'small danger', onclick: guard(async () => { if (!confirm('Annuler cette absence ?')) return; app.store.append('absence.cancel', a.id, {}, ''); toast('Absence annulée'); }) }, 'Annuler'))))) : h('div', { class: 'muted' }, 'Aucune absence.')),
      h('div', { class: 'card' }, h('h2', null, 'Corrections du solde'),
        h('p', { class: 'muted' }, 'Un ajustement ajoute une ligne datée au grand livre (jamais d\'écrasement) ; le reliquat de départ est le solde au ' + Dates.fr(op ? op.asOf : '2022-12-31') + '.'),
        h('div', { class: 'row' }, field('Reliquat de départ (jours)', opF.days), field('Motif', opF.reason),
          h('div', null, h('button', { onclick: guard(async () => {
            if (opF.days.value === '') throw new Error('Saisissez un nombre de jours');
            app.store.append('opening.set', id, { asOf: op ? op.asOf : '2022-12-31', days: parseFloat(opF.days.value), source: 'manual' }, opF.reason.value.trim()); toast('Reliquat corrigé');
          }) }, 'Corriger le reliquat'))),
        h('div', { class: 'row' }, field('Date', adjF.date), field('Jours (+/−)', adjF.days), field('Motif', adjF.reason),
          h('div', null, h('button', { onclick: guard(async () => {
            const d = parseFloat(adjF.days.value);
            if (!adjF.date.value || isNaN(d) || d === 0) throw new Error('Date et nombre de jours non nul requis');
            app.store.append('adjustment.add', app.store.newId('adj'), { empId: id, date: adjF.date.value, days: d, reason: adjF.reason.value.trim() || 'Ajustement' }, adjF.reason.value.trim()); toast('Ajustement ajouté');
          }) }, 'Ajouter un ajustement'))),
        adjs.length ? table(['Date', 'Motif', { t: 'Jours', n: true }, ''], adjs.map(a => h('tr', null, h('td', null, Dates.fr(a.date)), h('td', null, a.reason), h('td', { class: 'n' }, signed(a.days)),
          h('td', { class: 'n' }, h('button', { class: 'small danger', onclick: guard(async () => { if (!confirm('Annuler cet ajustement ?')) return; app.store.append('adjustment.void', a.id, {}, ''); }) }, 'Annuler'))))) : null),
      h('div', { class: 'card' }, h('h2', null, 'Grand livre'), ledgerView.length ? ledgerView : h('div', { class: 'muted' }, 'Aucun mouvement.')));
  }

  // ---------- salariés (fiches) ----------
  const OPTIONS = {
    family: ['Célibataire', 'Marié(e)', 'Divorcé(e)', 'Veuf(ve)'],
    company: ['HRC Consulting', 'Horeca Export'],
    contract: ['CDI Validé', 'CDI en période d\'essai', 'CDI en redéploiement', 'CDI non validé', 'Démission'],
    category: ['Actif', 'En Formation', 'Recruté', 'Sortant', 'Non validé', 'Période d\'Essai'],
    job: ['Directeur', 'Superviseur', 'Technicien Support', 'Superviseur en charge de saisie', 'Opératrice de saisie']
  };
  const PROFILE_FIELDS = [
    ['Emploi', [['company', 'Société', 'list'], ['companyEntry', 'Entrée dans la société actuelle (transfert)', 'date'], ['job', 'Poste / qualification', 'combo'], ['dept', 'Service'], ['category', 'Statut', 'list'], ['contract', 'Contrat', 'list'], ['contractEnd', 'Fin de contrat', 'date']]],
    ['Identité', [['birth', 'Date de naissance', 'date'], ['nationality', 'Nationalité'], ['cin', 'CIN'], ['family', 'Situation familiale', 'list'], ['children', 'Enfants à charge', 'number'], ['phone', 'Téléphone'], ['email', 'E-mail', 'email'], ['address', 'Adresse']]],
    ['Contact en cas d\'urgence', [['emergencyName', 'Nom'], ['emergencyPhone', 'Téléphone']]],
    ['Social', [['cnss', 'N° CNSS']]],
    ['Paie (navette)', [['salaryNet', 'Salaire net de base', 'money'], ['bonusAttendance', 'Prime assiduité', 'money'], ['bonusPerf', 'Prime rendement', 'money']]]
  ];
  const CORE_FIELDS = ['company', 'cin', 'cnss', 'birth', 'family', 'contract', 'job', 'emergencyName', 'emergencyPhone'];
  const missingOf = e => CORE_FIELDS.filter(k => e[k] == null || e[k] === '');
  const showVal = (e, k, type) => {
    const v = e[k];
    if (v == null || v === '') return h('b', { class: 'miss' }, 'non renseigné');
    return h('b', null, type === 'date' ? Dates.fr(v) : type === 'money' ? String(v).replace('.', ',') + ' DH' : String(v));
  };

  function staffStatus(x) {
    return x.future ? h('span', { class: 'chip' }, 'pas encore entré') : x.former ? h('span', { class: 'chip bad' }, 'sorti') : h('span', { class: 'chip ok' }, 'actif');
  }

  function contractCard(info) {
    const st = app.store.state();
    const counts = {};
    info.forEach(x => { const c = (x.e.contract || '').trim(); if (c) counts[c] = (counts[c] || 0) + 1; });
    const keys = Object.keys(counts).sort();
    if (!keys.length) return null;
    const norm = Projection.normContract;
    const map = Object.assign({}, st.settings.contractActive);
    return h('div', { class: 'card' }, h('h2', null, 'Types de contrat'),
      h('p', { class: 'muted' }, 'Un salarié est « actif » si son type de contrat est coché ici (et qu\'il n\'a pas de date de sortie passée). Cochez ou décochez selon vos intitulés.'),
      keys.map(k => {
        const cur = Projection.contractActive(st.settings, k);
        return h('div', { class: 'list-row' }, h('div', null, h('b', null, k), h('small', null, counts[k] + ' salarié(s)' + (cur == null ? ' · à préciser' : ''))),
          bySwitch(cur ? 'Actif' : 'Sorti / inactif', !!cur, async v => { map[norm(k)] = v; app.store.append('settings.set', 'settings', { contractActive: Object.assign({}, map) }, 'Type de contrat « ' + k + ' » : ' + (v ? 'actif' : 'inactif')); }));
      }));
  }

  function viewStaff(id) {
    if (id) return viewStaffFile(id);
    let info = employeesInfo();
    const nA = info.filter(x => x.active).length, nF = info.filter(x => x.former).length, nFut = info.filter(x => x.future).length;
    const incomplete = info.filter(x => (x.active || x.future) && missingOf(x.e).length).length;
    const f = app.staffFilter || 'active';
    const q = Match.normName(app.q || '');
    info = info.filter(x => f === 'all' || (f === 'former' ? x.former : !x.former));
    const cos = Array.from(new Set(employeesInfo().map(x => x.e.company).filter(Boolean))).sort();
    const cf = app.staffCompany || '';
    if (cf) info = info.filter(x => x.e.company === cf);
    if (q) info = info.filter(x => Match.normName(x.e.name).includes(q) || String(x.e.matricule) === q);
    return h('div', null,
      h('div', { class: 'top' }, h('div', null, h('h1', null, 'Salariés'), h('p', { class: 'sub' }, 'Fiches du personnel · actif ou non d\'après le contrat')),
        h('div', { class: 'actions', style: 'margin-top:0;align-items:center' },
          seg([['active', 'Actifs'], ['former', 'Anciens'], ['all', 'Tous']], f, k => { app.staffFilter = k; render(); }, 'Filtre'),
          cos.length > 1 ? seg([['', 'Sociétés']].concat(cos.map(c => [c, c])), cf, k => { app.staffCompany = k; render(); }, 'Société') : null,
          h('button', { class: 'primary', onclick: () => { app.newEmp = !app.newEmp; render(); } }, '+ Nouvelle fiche'))),
      app.newEmp ? staffForm(null) : null,
      h('div', { class: 'grid' },
        h('div', { class: 'kpi' }, h('b', null, nA), h('span', null, 'actifs aujourd\'hui')),
        h('div', { class: 'kpi' }, h('b', null, nF), h('span', null, 'sortis / contrat terminé')),
        h('div', { class: 'kpi' }, h('b', null, nFut), h('span', null, 'pas encore entrés')),
        h('div', { class: 'kpi' }, h('b', null, incomplete), h('span', null, 'fiches à compléter'))),
      h('div', { class: 'card' }, info.length ? table(['Mat.', 'Salarié', 'Société', 'Poste', 'Contrat', 'CIN', 'CNSS', 'Téléphone', 'Statut'].map((t, i) => i === 0 ? { t, n: true } : t),
        info.map(x => { const m = missingOf(x.e).length; return h('tr', { class: 'click', onclick: () => go('staff/' + encodeURIComponent(x.e.id)) },
          h('td', { class: 'n' }, x.e.matricule),
          h('td', null, h('span', { class: 'avatar' }, initials(x.e.name)), x.e.name, m && !x.former ? h('span', { class: 'chip warnc', title: 'Champs manquants : ' + missingOf(x.e).join(', ') }, 'à compléter') : null),
          h('td', null, x.e.company || ''), h('td', null, x.e.job || ''), h('td', null, x.e.contract || ''), h('td', null, x.e.cin || ''), h('td', null, x.e.cnss || ''), h('td', null, x.e.phone || ''), h('td', null, staffStatus(x))); }))
        : h('div', { class: 'muted' }, 'Aucune fiche. Faites l\'import initial (fiche des salariés) ou créez-en une.')),
      contractCard(employeesInfo()));
  }

  function staffForm(emp) {
    const inp = {};
    const mk = (k, type) => {
      const v = emp ? emp[k] : null;
      if (type === 'combo') { const dl = h('datalist', { id: 'dl-' + k }, OPTIONS[k].map(o => h('option', { value: o }))); return h('span', { style: 'display:block' }, h('input', { type: 'text', list: 'dl-' + k, value: v == null ? '' : v, placeholder: 'Choisir ou saisir' }), dl); }
      if (type === 'list') { const opts = OPTIONS[k]; return h('select', null, h('option', { value: '' }, '—'), (v && !opts.includes(v) ? [v] : []).concat(opts).map(o => h('option', { value: o, selected: o === v }, o))); }
      return h('input', { type: type === 'money' ? 'number' : type || 'text', value: v == null ? '' : v, step: type === 'number' ? '1' : type === 'money' ? 'any' : null, min: type === 'number' || type === 'money' ? '0' : null });
    };
    const base = {
      matricule: h('input', { type: 'number', value: emp ? emp.matricule : '', disabled: !!emp }),
      name: h('input', { value: emp ? emp.name : '' }),
      hire: h('input', { type: 'date', value: emp && emp.hire ? emp.hire : '' }),
      exit: h('input', { type: 'date', value: emp && emp.exit ? emp.exit : '' }),
      notes: h('textarea', { placeholder: 'Notes internes' }, emp && emp.notes ? emp.notes : ''),
      reason: h('input', { placeholder: emp ? 'Motif de la modification (facultatif)' : 'Motif (facultatif)' })
    };
    return h('div', { class: 'card' }, h('h2', null, emp ? 'Modifier la fiche' : 'Nouvelle fiche salarié'),
      h('h3', null, 'Base'),
      h('div', { class: 'row' }, field('Matricule', base.matricule), field('Nom complet', base.name), field('Date d\'entrée', base.hire), field('Date de sortie (si départ)', base.exit)),
      PROFILE_FIELDS.map(([title, fields]) => [h('h3', null, title), h('div', { class: 'row' }, fields.map(([k, label, type]) => { inp[k] = mk(k, type); return field(label, inp[k]); }))]),
      h('h3', null, 'Notes'), base.notes, field('Motif', base.reason),
      h('div', { class: 'actions' },
        h('button', { class: 'primary', onclick: guard(async () => {
          const st = app.store.state();
          const mat = parseInt(base.matricule.value, 10);
          if (!emp && !(mat > 0)) throw new Error('Matricule requis');
          const id = emp ? emp.id : 'emp-' + mat;
          if (!emp && st.employees.has(id)) throw new Error('Ce matricule existe déjà');
          if (!base.name.value.trim()) throw new Error('Nom requis');
          if (!base.hire.value) throw new Error('Date d\'entrée requise');
          const data = { matricule: emp ? emp.matricule : mat, name: base.name.value.trim(), hire: base.hire.value, exit: base.exit.value || null, notes: base.notes.value.trim(), source: emp ? emp.source : 'manual' };
          for (const k in inp) { const el = inp[k].tagName === 'SPAN' ? inp[k].querySelector('input') : inp[k]; const v = el.value.trim(); data[k] = k === 'children' ? (v === '' ? null : parseInt(v, 10)) : ['salaryNet', 'bonusAttendance', 'bonusPerf'].includes(k) ? (v === '' ? null : parseFloat(v)) : v; }
          if (emp) { data.locked = true; data.profileLocked = true; }
          app.store.append('employee.set', id, data, base.reason.value.trim());
          app.newEmp = false; app.editStaff = false;
          toast(emp ? 'Fiche modifiée' : 'Fiche créée');
          if (!emp) go('staff/' + encodeURIComponent(id));
        }) }, 'Enregistrer'),
        h('button', { onclick: () => { app.newEmp = false; app.editStaff = false; render(); } }, 'Annuler')));
  }

  function viewStaffFile(id) {
    const st = app.store.state();
    const e = st.employees.get(id);
    if (!e) return h('div', { class: 'card' }, 'Fiche introuvable. ', h('a', { href: '#/staff' }, 'Retour à la liste'));
    const x = employeesInfo().find(i => i.e.id === id);
    const hire = e.hire ? Dates.parse(e.hire) : null;
    const years = hire && hire <= app.today ? Dates.fullYears(hire, app.today) : null;
    const miss = missingOf(e);
    return h('div', null,
      h('div', { class: 'top' }, h('div', null, h('p', { class: 'sub', style: 'margin-bottom:10px' }, h('a', { href: '#/staff' }, '← Salariés')),
        h('div', { class: 'profile' }, h('span', { class: 'avatar lg' }, initials(e.name)),
          h('div', null, h('h1', null, e.name, staffStatus(x)), h('div', { class: 'muted' }, (e.company ? e.company + ' · ' : '') + 'Matricule ' + e.matricule + (e.job ? ' · ' + e.job : '') + ' · entrée le ' + Dates.fr(e.hire) + (e.companyEntry && e.companyEntry !== e.hire ? ' (dans la société depuis le ' + Dates.fr(e.companyEntry) + ')' : '') + (e.exit ? ' · sortie le ' + Dates.fr(e.exit) : '')),
            h('div', { style: 'margin-top:6px' }, years != null ? h('span', { class: 'pill-chip' }, years + (years > 1 ? ' ans' : ' an') + ' d\'ancienneté') : null, e.profileLocked ? h('span', { class: 'chip lock' }, 'fiche corrigée dans le portail') : null)))),
        h('div', { class: 'actions', style: 'margin-top:0' }, h('button', { onclick: () => go('employee/' + encodeURIComponent(id)) }, 'Voir les congés'),
          h('button', { class: 'danger', onclick: guard(async () => {
            const n = Array.from(st.absences.values()).filter(a => a.empId === id && Projection.isValid(a)).length;
            if (!confirm('Supprimer la fiche de ' + e.name + ' ?\n\nSes ' + n + ' absence(s) et son solde disparaissent du portail (le journal garde la trace). Un nouvel import ne la recréera pas.')) return;
            app.store.append('employee.del', id, { name: e.name }, '');
            toast('Fiche supprimée'); go('staff');
          }) }, 'Supprimer'),
          h('button', { class: 'primary', onclick: () => { app.editStaff = !app.editStaff; render(); } }, 'Modifier la fiche'))),
      app.editStaff ? staffForm(e) : null,
      miss.length ? h('div', { class: 'alert' }, 'À compléter : ' + miss.map(k => ({ company: 'société', cin: 'CIN', cnss: 'N° CNSS', birth: 'date de naissance', family: 'situation familiale', contract: 'contrat', job: 'poste', emergencyName: 'contact d\'urgence (nom)', emergencyPhone: 'contact d\'urgence (téléphone)' })[k]).join(', ')) : null,
      PROFILE_FIELDS.map(([title, fields]) => h('div', { class: 'card' }, h('h2', null, title),
        h('div', { class: 'dl' }, fields.map(([k, label, type]) => h('div', null, h('small', null, label), showVal(e, k, type)))))),
      e.notes ? h('div', { class: 'card' }, h('h2', null, 'Notes'), h('p', { style: 'white-space:pre-wrap;margin:0' }, e.notes)) : null,
      h('div', { class: 'card' }, h('h2', null, 'Bulletins de paie & salaire'),
        h('p', { class: 'muted', style: 'margin:0' }, 'À venir : import des fiches de paie pour récupérer salaire, CNSS et autres informations, et suivre la masse salariale.')));
  }

  // ---------- mouvements (extraction) et contrôle ----------
  const CAT = { cp: 'Congé pris', abs: 'Absence', rec: 'Récupération', acq: 'Acquisition', adj: 'Ajustement / report' };
  const CAT_SWITCH = { cp: 'Congés pris', abs: 'Absences', rec: 'Récupérations', acq: 'Acquisitions', adj: 'Ajustements / report' };
  function movementRows(st, f) {
    const out = [];
    const from = f.from || '0000-01-01', to = f.to || '9999-12-31';
    for (const e of Array.from(st.employees.values()).sort(byMat)) {
      if (f.emp && e.id !== f.emp) continue;
      if (f.company && (e.company || '') !== f.company) continue;
      for (const l of Projection.ledger(st, e.id, app.today)) {
        if (l.date < from || l.date > to) continue;
        let cat = 'adj', type = l.kind === 'opening' ? 'Reliquat de départ' : l.kind === 'expiry' ? 'Report expiré' : 'Ajustement', hours = null, source = '';
        if (l.kind === 'accrual') { cat = 'acq'; type = 'Acquisition mensuelle'; }
        if (l.kind === 'absence') {
          const a = st.absences.get(l.ref);
          type = a && TYPES[a.type] ? TYPES[a.type].label : 'Absence';
          cat = a && a.type === 'CP' ? 'cp' : a && (a.type === 'REC' || a.type === 'FTR') ? 'rec' : 'abs';
          if (a) { hours = a.hours || null; source = a.source === 'import' ? 'import' : 'manuel'; }
        }
        if (!f.cats[cat]) continue;
        out.push({ date: l.date, mat: e.matricule, name: e.name, company: e.company || '', cat: CAT[cat], type, detail: l.label + (hours ? ' · ' + fmt(hours) + ' h' : ''), days: l.days != null ? l.days : Math.abs(l.delta), delta: l.delta, balance: l.balance, source });
      }
    }
    out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.mat - b.mat));
    return out;
  }
  const MOV_COLS = [['date', 'Date'], ['mat', 'Mat.'], ['name', 'Salarié'], ['company', 'Société'], ['cat', 'Catégorie'], ['type', 'Type'], ['detail', 'Détail'], ['days', 'Jours'], ['delta', 'Variation du solde'], ['balance', 'Solde après'], ['source', 'Origine']];
  const movCell = (k, v) => k === 'date' ? Dates.fr(v) : (k === 'days' || k === 'delta' || k === 'balance') ? fmt(v) : v == null ? '' : String(v);
  function download(name, text, mime) {
    const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: mime })), download: name });
    document.body.appendChild(a); a.click(); a.remove();
  }

  function viewMovements() {
    const st = app.store.state();
    const y = app.today.getUTCFullYear();
    const f = app.mov = app.mov || { emp: '', company: '', from: y + '-01-01', to: todayIso(), cats: { cp: true, abs: true, rec: true, acq: false, adj: false } };
    const emps = Array.from(st.employees.values()).sort(byMat);
    const cos = Array.from(new Set(emps.map(e => e.company).filter(Boolean))).sort();
    const rows = movementRows(st, f);
    const sel = (opts, val, on) => { const s = h('select', null, opts.map(([v, l]) => h('option', { value: v, selected: v === val }, l))); s.addEventListener('change', () => on(s.value)); return s; };
    const dateIn = (val, on) => { const i = h('input', { type: 'date', value: val }); i.addEventListener('change', () => on(i.value)); return i; };
    const sumDays = c => Dates.round2(rows.filter(r => r.cat === CAT[c]).reduce((s, r) => s + r.days, 0));
    const csv = '﻿' + [MOV_COLS.map(c => c[1])].concat(rows.map(r => MOV_COLS.map(([k]) => movCell(k, r[k])))).map(r => r.map(v => /[;"\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : v).join(';')).join('\r\n');
    const shown = rows.slice(-500).reverse();
    return h('div', null,
      h('div', { class: 'top' }, h('div', null, h('h1', null, 'Mouvements'), h('p', { class: 'sub' }, 'Détail des congés, absences, acquisitions et ajustements, avec le solde après chaque ligne · extractible')),
        h('div', { class: 'actions', style: 'margin-top:0' },
          h('button', { onclick: guard(async () => { try { await navigator.clipboard.writeText([MOV_COLS.map(c => c[1])].concat(rows.map(r => MOV_COLS.map(([k]) => movCell(k, r[k])))).map(r => r.join('\t')).join('\n')); toast('Copié : collez dans Google Sheets ou Excel'); } catch (e) { throw new Error('Copie impossible : utilisez le téléchargement'); } }) }, 'Copier'),
          h('button', { class: 'primary', onclick: () => { download('mouvements-' + todayIso() + '.csv', csv, 'text/csv;charset=utf-8'); toast('Fichier téléchargé'); } }, 'Télécharger (CSV Excel)'))),
      h('div', { class: 'card' },
        h('div', { class: 'row' },
          field('Salarié', sel([['', 'Tous']].concat(emps.map(e => [e.id, e.matricule + ' · ' + e.name])), f.emp, v => { f.emp = v; render(); })),
          cos.length ? field('Société', sel([['', 'Toutes']].concat(cos.map(c => [c, c])), f.company, v => { f.company = v; render(); })) : null,
          field('Du', dateIn(f.from, v => { f.from = v; render(); })), field('Au', dateIn(f.to, v => { f.to = v; render(); }))),
        h('div', { class: 'row check', style: 'margin-top:10px' }, Object.keys(CAT).map(c => bySwitch(CAT_SWITCH[c], f.cats[c], v => { f.cats[c] = v; render(); }))),
        h('p', { class: 'muted', style: 'margin:10px 0 0' }, rows.length + ' ligne(s) · congés pris : ' + fmt(sumDays('cp')) + ' j · absences : ' + fmt(sumDays('abs')) + ' j · une absence sur plusieurs jours est datée de son premier jour')),
      h('div', { class: 'card' }, shown.length ? table(MOV_COLS.map(c => ({ t: c[1], n: ['mat', 'days', 'delta', 'balance'].includes(c[0]) })), shown.map(r => h('tr', null, MOV_COLS.map(([k]) => h('td', { class: ['mat', 'days', 'delta', 'balance'].includes(k) ? 'n' + (k === 'delta' ? (r.delta < 0 ? ' neg' : r.delta > 0 ? ' pos' : ' muted') : '') : '' }, movCell(k, r[k])))))) : h('div', { class: 'muted' }, 'Aucun mouvement pour ces filtres.'),
        rows.length > 500 ? h('p', { class: 'muted', style: 'margin:10px 0 0' }, 'Les 500 plus récents sont affichés ; le téléchargement contient les ' + rows.length + ' lignes.') : null),
      controlCard(st));
  }

  // Contrôle : solde fin d'année du portail et jours pris, face aux valeurs de la feuille de calcul brut
  function controlCard(st) {
    const lines = [];
    const lastYear = app.today.getUTCFullYear();
    for (const e of Array.from(st.employees.values()).sort(byMat)) {
      if (!e.sheetRef) continue;
      const rows = Projection.yearRows(st, e.id, app.today).rows;
      for (const y of Object.keys(e.sheetRef).map(Number).sort()) {
        if (y >= lastYear) continue;
        const r = rows.find(x => x.year === y), s = e.sheetRef[y];
        if (!r || !r.started) continue;
        const dSolde = s.reliq != null ? Dates.round2(r.solde - s.reliq) : null;
        const dPris = s.pris != null ? Dates.round2(r.pris - s.pris) : null;
        lines.push({ e, y, r, s, dSolde, dPris, bad: (dSolde != null && Math.abs(dSolde) > 0.01) || (dPris != null && Math.abs(dPris) > 0.01) });
      }
    }
    if (!lines.length) return h('div', { class: 'card' }, h('h2', null, 'Contrôle avec la feuille de calcul brut'), h('p', { class: 'muted', style: 'margin:0' }, 'Aucune valeur de contrôle : relancez l\'import (Analyser puis Appliquer) avec la feuille de calcul brut pour comparer les soldes.'));
    const bad = lines.filter(l => l.bad);
    return h('div', { class: 'card' }, h('h2', null, 'Contrôle avec la feuille de calcul brut'),
      h('p', { class: 'muted' }, bad.length ? bad.length + ' écart(s) sur ' + lines.length + ' comparaison(s) (années terminées). Un écart sur les jours pris vient du calendrier ; un écart sur le solde vient d\'un point de départ, d\'un droit ou d\'un ajustement différent.' : 'Aucun écart : le calcul du portail correspond à la feuille sur ' + lines.length + ' comparaison(s).'),
      bad.length ? table(['Salarié', 'Année', { t: 'Pris portail', n: true }, { t: 'Pris feuille', n: true }, { t: 'Écart pris', n: true }, { t: 'Solde fin portail', n: true }, { t: 'Reliquat feuille', n: true }, { t: 'Écart solde', n: true }],
        bad.map(l => h('tr', { class: 'click', onclick: () => go('employee/' + encodeURIComponent(l.e.id)) }, h('td', null, l.e.name), h('td', null, l.y), h('td', { class: 'n' }, fmt(l.r.pris)), h('td', { class: 'n' }, l.s.pris != null ? fmt(l.s.pris) : '—'),
          h('td', { class: 'n ' + (l.dPris ? 'neg' : 'muted') }, l.dPris != null ? signed(l.dPris) : '—'), h('td', { class: 'n' }, fmt(l.r.solde)), h('td', { class: 'n' }, l.s.reliq != null ? fmt(l.s.reliq) : '—'), h('td', { class: 'n ' + (l.dSolde ? 'neg' : 'muted') }, l.dSolde != null ? signed(l.dSolde) : '—')))) : null);
  }

  // ---------- caisse ----------
  const cashRows = st => {
    const list = Array.from(st.cash.values()).filter(c => !st.settings.cashStart || c.date >= st.settings.cashStart);
    const o = st.settings.cashOpening;
    if (o != null && o !== '') list.push({ id: 'cash-opening', synthetic: true, date: st.settings.cashStart || list.reduce((m, c) => (c.date < m ? c.date : m), todayIso()), type: 'Report', who: '', supplier: '', detail: 'Solde initial', amount: Number(o), ord: -2 });
    return Cash.ledger(list);
  };
  const money = n => n == null ? '' : (n < 0 ? '−' : '') + Math.abs(n).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' dh';

  const CASH_SUPPLIERS = ['Marjane', 'Carrefour', 'Droguerie', 'Mme Fatiha', 'Librairie', 'Plombier', 'Électricien', 'Pâtisserie', 'Electroplanet'];
  const CASH_DETAILS = ['Course Bureau', 'Fourniture Bureau', 'Accessoire Électro', 'Ménage', 'Réparation', 'Activité Social'];
  const CASH_WHO = ['Abdelhamid', 'Basma', 'FXn'];

  // Liste de choix avec option « Personnalisé » (saisie libre)
  function choice(list, value, label) {
    const known = list.includes(value);
    const sel = h('select', null, h('option', { value: '' }, '—'), list.map(x => h('option', { value: x, selected: x === value }, x)), h('option', { value: '__custom', selected: !!value && !known }, 'Personnalisé…'));
    const inp = h('input', { value: value && !known ? value : '', placeholder: label + ' (saisie libre)', style: 'margin-top:6px;display:' + (value && !known ? 'block' : 'none') });
    sel.addEventListener('change', () => { inp.style.display = sel.value === '__custom' ? 'block' : 'none'; if (sel.value === '__custom') inp.focus(); });
    return { el: h('div', null, h('label', null, label), sel, inp), get: () => (sel.value === '__custom' ? inp.value.trim() : sel.value) };
  }

  function cashForm(st, ent) {
    const types = Cash.KINDS.map(k => k[0]);
    if (ent && !types.includes(ent.type)) types.push(ent.type);
    const f = {
      type: h('select', null, types.map(t => h('option', { value: t, selected: ent ? ent.type === t : t === 'Achat' }, t))),
      date: h('input', { type: 'date', value: ent ? ent.date : todayIso() }),
      who: choice(CASH_WHO, ent ? ent.who || '' : '', 'Qui'),
      supplier: choice(CASH_SUPPLIERS, ent ? ent.supplier || '' : '', 'Fournisseur'),
      detail: choice(CASH_DETAILS, ent ? ent.detail || '' : '', 'Détail'),
      ttc: h('input', { type: 'number', step: '0.01', min: '0', value: ent ? Math.abs(ent.amount) : '' }),
      remis: h('select', null, [['', '—'], ['Oui', 'Oui'], ['Non', 'Non']].map(([v, l]) => h('option', { value: v, selected: ent ? (ent.remis || '') === v : v === '' }, l)))
    };
    return h('div', { class: 'card' }, h('h2', null, ent ? 'Modifier le mouvement de caisse' : 'Nouveau mouvement de caisse'),
      h('div', { class: 'row' }, field('Type', f.type), field('Date', f.date), f.who.el, field('Total TTC (dh)', f.ttc)),
      h('div', { class: 'row' }, f.supplier.el, f.detail.el, field('Remis à Proximo', f.remis)),
      h('p', { class: 'muted', style: 'margin:8px 0 0' }, 'Dépôt : ajouté à la caisse · Achat et retrait : retirés de la caisse.'),
      h('div', { class: 'actions' },
        h('button', { class: 'primary', onclick: guard(async () => {
          const v = parseFloat(f.ttc.value);
          if (!f.date.value) throw new Error('Indiquez la date');
          if (!(v > 0)) throw new Error('Indiquez un montant TTC supérieur à 0');
          const type = f.type.value, sign = Cash.signFor(type) || (ent && ent.amount < 0 ? -1 : 1);
          const id = ent ? ent.id : app.store.newId('cash');
          app.store.append('cash.set', id, { date: f.date.value, type, who: f.who.get(), supplier: f.supplier.get(), detail: f.detail.get(), amount: Dates.round2(v * sign), remis: f.remis.value, ord: ent ? ent.ord : 1e6 + Date.now() % 1e9, locked: true }, '');
          app.cashForm = null; toast('Mouvement enregistré');
        }) }, 'Enregistrer'),
        h('button', { onclick: () => { app.cashForm = null; render(); } }, 'Annuler')));
  }

  function cashImportCard(st) {
    const s = st.settings.sources;
    const plan = app.cashPlan;
    const run = async parsed => { app.cashPlan = Cash.plan(parsed, app.store.state()); app.cashPlan.parsed = parsed; render(); };
    const input = h('input', { type: 'file', accept: '.csv,text/csv' });
    return h('div', { class: 'card' }, h('h2', null, 'Importer le journal de caisse'),
      h('div', { class: 'row' }, field('Solde initial (dh)', (() => { const i = h('input', { type: 'number', step: '0.01', value: st.settings.cashOpening == null ? '' : st.settings.cashOpening, placeholder: 'repris de la feuille' }); i.addEventListener('change', () => { app.store.append('settings.set', 'settings', { cashOpening: i.value === '' ? null : Dates.round2(parseFloat(i.value)) }, 'Caisse : solde initial'); app.cashPlan = null; toast(i.value === '' ? 'Solde initial repris de la feuille' : 'Solde initial : ' + money(parseFloat(i.value))); }); return i; })()),
        field('Calculer le solde à partir du', (() => { const i = h('input', { type: 'date', value: st.settings.cashStart || '' }); i.addEventListener('change', () => { app.store.append('settings.set', 'settings', { cashStart: i.value }, 'Caisse : début du calcul du solde'); app.cashPlan = null; toast(i.value ? 'Le solde sera calculé à partir du ' + Dates.fr(i.value) + ' : relancez la lecture du journal' : 'Solde calculé sur tout l\'historique'); }); return i; })()),
        h('div', { class: 'muted', style: 'align-self:end' }, 'Les lignes antérieures sont ignorées. Solde initial vide : il est repris de la colonne « Solde Caisse » de la feuille ; renseigné : il remplace cette valeur. Les lignes sans date ne sont jamais importées.')),
      h('p', { class: 'muted' }, 'Le journal Google Sheets sert à la reprise initiale. Rejouer l\'import n\'ajoute que les nouvelles lignes ; une ligne corrigée ou supprimée ici n\'est jamais rétablie.'),
      h('div', { class: 'actions' },
        h('button', { onclick: guard(async () => { if (!app.auth) await connectGoogle(); if (!s.cashSheetId) throw new Error('Indiquez le classeur de la caisse dans les paramètres'); await run(Cash.parseCashRows(await Sheets.fetchRowsViaApi(app.auth.getToken, s.cashSheetId, s.cashGid))); }) }, 'Lire depuis Google Sheets'),
        input, h('button', { onclick: guard(async () => { if (!input.files.length) throw new Error('Choisissez un fichier CSV'); await run(Cash.parseCashRows(Csv.parse(await readFile(input.files[0])))); }) }, 'Analyser le CSV')),
      plan ? h('div', { style: 'margin-top:12px' },
        plan.changes ? [h('div', { class: 'alert ok' }, plan.report.added.length + ' ligne(s) à ajouter' + (plan.report.opening ? ' · solde repris : ' + money(plan.report.opening) : '') + (plan.report.removed.length ? ' · ' + plan.report.removed.length + ' retirée(s) de la feuille' : '')),
          h('details', null, h('summary', null, 'Voir le détail'), plan.report.added.slice(0, 200).map(x => h('div', null, x)), plan.report.removed.map(x => h('div', { class: 'alert' }, 'Retirée : ' + x))),
          h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: guard(async () => { app.store.appendMany(plan.events); app.cashPlan = null; toast('Journal de caisse importé'); }) }, 'Appliquer')) ]
          : h('div', { class: 'alert ok' }, 'Rien à importer : la caisse est à jour.'),
        h('p', { class: 'muted' }, (plan.report.undated ? plan.report.undated + ' ligne(s) sans date ou sans montant ignorée(s)' : '') + (plan.report.undated && plan.report.before ? ' · ' : '') + (plan.report.before ? plan.report.before + ' ligne(s) antérieure(s) à la date de début ignorée(s)' : '')),
        plan.report.check ? h('p', { class: 'muted' }, 'Solde de la feuille au ' + Dates.fr(plan.report.check.date) + ' : ' + money(plan.report.check.sheetBalance) + ' · solde du portail : ' + money((rows => rows.length ? rows[rows.length - 1].balance : 0)(Cash.ledger(Array.from(st.cash.values()).concat(plan.events.filter(e => e.type === 'cash.set').map(e => Object.assign({ id: e.entityId }, e.data)))))) + ' (après import)') : null) : null);
  }

  function cashCheckCard(st, rows) {
    const f = { date: h('input', { type: 'date', value: todayIso() }), counted: h('input', { type: 'number', step: '0.01', placeholder: 'Espèces comptées (dh)' }), note: h('input', { placeholder: 'Remarque (facultatif)' }) };
    const checks = Array.from(st.cashChecks.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 8);
    const theo = () => Cash.balanceAt(rows, f.date.value);
    const hint = h('span', { class: 'muted' }, '');
    const upd = () => { const c = parseFloat(f.counted.value); hint.textContent = 'Solde théorique : ' + money(theo()) + (isNaN(c) ? '' : ' · écart : ' + money(Dates.round2(c - theo()))); };
    f.date.addEventListener('input', upd); f.counted.addEventListener('input', upd); upd();
    return h('div', { class: 'card' }, h('h2', null, 'Contrôle de caisse'),
      h('div', { class: 'row' }, field('Date', f.date), field('Comptage', f.counted), field('Remarque', f.note)), hint,
      h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: guard(async () => {
        const c = parseFloat(f.counted.value); if (isNaN(c)) throw new Error('Indiquez le montant compté');
        app.store.append('cashcheck.set', f.date.value, { counted: c, theoretical: theo(), diff: Dates.round2(c - theo()), note: f.note.value.trim() }, ''); toast('Contrôle enregistré');
      }) }, 'Enregistrer le contrôle')),
      checks.length ? table(['Date', { t: 'Théorique', n: true }, { t: 'Compté', n: true }, { t: 'Écart', n: true }, 'Remarque'], checks.map(([d, c]) => h('tr', null, h('td', null, Dates.fr(d)), h('td', { class: 'n' }, money(c.theoretical)), h('td', { class: 'n' }, money(c.counted)), h('td', { class: 'n ' + (Math.abs(c.diff || 0) > 0.004 ? 'neg' : 'pos') }, money(c.diff)), h('td', null, c.note || '')))) : null);
  }

  const CASH_COLS = [['date', 'Date'], ['type', 'Type'], ['who', 'Qui'], ['supplier', 'Fournisseur'], ['detail', 'Détail'], ['in', 'Entrée'], ['out', 'Sortie'], ['remis', 'Remis à Proximo'], ['balance', 'Solde']];
  const cashCell = (k, r) => k === 'date' ? Dates.fr(r.date) : k === 'in' ? (r.amount > 0 ? String(r.amount).replace('.', ',') : '') : k === 'out' ? (r.amount < 0 ? String(-r.amount).replace('.', ',') : '') : k === 'balance' ? String(r.balance).replace('.', ',') : k === 'ht' || k === 'tva' ? (r[k] == null ? '' : String(Math.abs(r[k])).replace('.', ',')) : (r[k] || '');

  function viewCash() {
    const st = app.store.state();
    const all = cashRows(st);
    const f = app.cashF = app.cashF || { mode: 'all', month: todayIso().slice(0, 7), year: app.today.getUTCFullYear(), from: '', to: '', q: '', dir: '' };
    const range = f.mode === 'month' && f.month ? [f.month + '-01', f.month + '-31'] : f.mode === 'year' ? [f.year + '-01-01', f.year + '-12-31'] : f.mode === 'custom' ? [f.from, f.to] : ['', ''];
    const q = f.q.trim().toLowerCase();
    const rows = all.filter(r => (!range[0] || r.date >= range[0]) && (!range[1] || r.date <= range[1]) && (!f.dir || (f.dir === 'in') === (r.amount > 0)) && (!q || [r.type, r.who, r.invoice, r.supplier, r.detail].join(' ').toLowerCase().includes(q)));
    const bal = all.length ? all[all.length - 1].balance : 0;
    const mStart = todayIso().slice(0, 7) + '-01';
    const mSum = Cash.summary(all, mStart, todayIso()), fSum = Cash.summary(rows);
    const lastCheck = Array.from(st.cashChecks.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1))[0];
    const csv = '﻿' + [CASH_COLS.map(c => c[1])].concat(rows.map(r => CASH_COLS.map(([k]) => cashCell(k, r)))).map(r => r.map(v => /[;"\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : v).join(';')).join('\r\n');
    const dateIn = (val, on) => { const i = h('input', { type: 'date', value: val }); i.addEventListener('change', () => on(i.value)); return i; };
    const shown = rows.slice(-300).reverse();
    const edit = app.cashForm && app.cashForm.id ? st.cash.get(app.cashForm.id) : null;
    const search = h('input', { type: 'search', value: f.q, placeholder: 'Fournisseur, facture, détail…' });
    search.addEventListener('change', () => { f.q = search.value; render(); });
    return h('div', null,
      h('div', { class: 'top' }, h('div', null, h('h1', null, 'Caisse'), h('p', { class: 'sub' }, 'Entrées et sorties d\'espèces, solde cumulé et contrôle de caisse')),
        h('div', { class: 'actions', style: 'margin-top:0' },
          h('button', { onclick: () => { download('caisse-' + todayIso() + '.csv', csv, 'text/csv;charset=utf-8'); toast('Fichier téléchargé'); } }, 'Télécharger (CSV Excel)'),
          h('button', { class: 'primary', onclick: () => { app.cashForm = { new: true }; render(); } }, '+ Mouvement de caisse'))),
      h('div', { class: 'dash' },
        h('div', { class: 'tile s3' }, h('div', null, h('div', { class: 'lbl' }, 'Solde de caisse'), h('div', { class: 'val' }, money(bal)))),
        h('div', { class: 'tile s3' }, h('div', null, h('div', { class: 'lbl' }, 'Entrées du mois'), h('div', { class: 'val pos' }, money(mSum.in)))),
        h('div', { class: 'tile s3' }, h('div', null, h('div', { class: 'lbl' }, 'Sorties du mois'), h('div', { class: 'val neg' }, money(mSum.out)))),
        h('div', { class: 'tile s3' }, h('div', null, h('div', { class: 'lbl' }, 'Dernier contrôle'), h('div', { class: 'val' }, lastCheck ? Dates.fr(lastCheck[0]) : '—'), lastCheck ? h('small', { class: Math.abs(lastCheck[1].diff || 0) > 0.004 ? 'neg' : 'pos' }, 'écart ' + money(lastCheck[1].diff)) : null))),
      app.cashForm ? cashForm(st, edit) : null,
      h('div', { class: 'card' },
        h('div', { class: 'row' }, field('Période', seg([['all', 'Tout'], ['month', 'Mois'], ['year', 'Année'], ['custom', 'Personnalisé']], f.mode, k => { f.mode = k; render(); }, 'Période')),
          f.mode === 'month' ? field('Mois', (() => { const i = h('input', { type: 'month', value: f.month }); i.addEventListener('change', () => { f.month = i.value; render(); }); return i; })()) : null,
          f.mode === 'year' ? field('Année', (() => { const ys = Array.from(new Set(all.map(r => +r.date.slice(0, 4)).concat([app.today.getUTCFullYear()]))).sort((a, b) => b - a); const sl = h('select', null, ys.map(y => h('option', { value: y, selected: y === +f.year }, y))); sl.addEventListener('change', () => { f.year = +sl.value; render(); }); return sl; })()) : null,
          f.mode === 'custom' ? [field('Du', dateIn(f.from, v => { f.from = v; render(); })), field('Au', dateIn(f.to, v => { f.to = v; render(); }))] : null,
          field('Sens', (() => { const s = h('select', null, [['', 'Tous'], ['in', 'Entrées'], ['out', 'Sorties']].map(([v, l]) => h('option', { value: v, selected: f.dir === v }, l))); s.addEventListener('change', () => { f.dir = s.value; render(); }); return s; })()),
          field('Recherche', search)),
        h('p', { class: 'muted', style: 'margin:10px 0 0' }, rows.length + ' ligne(s) · entrées ' + money(fSum.in) + ' · sorties ' + money(fSum.out))),
      h('div', { class: 'card' }, shown.length ? table(CASH_COLS.map(c => ({ t: c[1], n: ['in', 'out', 'balance'].includes(c[0]) })).concat(['']), shown.map(r => h('tr', null,
        CASH_COLS.map(([k]) => h('td', { class: ['in', 'out', 'balance'].includes(k) ? 'n' + (k === 'in' ? ' pos' : k === 'out' ? ' neg' : '') : '' }, cashCell(k, r))),
        h('td', null, r.synthetic ? null : h('button', { class: 'small', onclick: () => { app.cashForm = { id: r.id }; render(); window.scrollTo(0, 0); } }, 'Modifier'), ' ',
          r.synthetic ? null : h('button', { class: 'small danger', onclick: guard(async () => { if (!confirm('Supprimer cette ligne de caisse ?')) return; app.store.append('cash.del', r.id, {}, ''); toast('Ligne supprimée'); }) }, 'Supprimer'))))) : h('div', { class: 'muted' }, all.length ? 'Aucun mouvement pour ces filtres.' : 'Aucun mouvement : importez le journal de caisse ci-dessous ou ajoutez un mouvement.'),
        rows.length > 300 ? h('p', { class: 'muted', style: 'margin:10px 0 0' }, 'Les 300 plus récents sont affichés ; le téléchargement contient les ' + rows.length + ' lignes.') : null),
      cashCheckCard(st, all),
      cashImportCard(st));
  }

  // ---------- navette de paie ----------
  function viewPayroll() {
    const st = app.store.state();
    const now = app.today;
    if (app.payYear == null) { app.payYear = now.getUTCFullYear(); app.payMonth = now.getUTCMonth(); }
    const companies = Array.from(new Set(OPTIONS.company.concat(Array.from(st.employees.values()).map(e => e.company).filter(Boolean))));
    const hasNone = Array.from(st.employees.values()).some(e => !e.company);
    const co = app.payCompany == null ? companies[0] : app.payCompany;
    const coOpt = co === '__all' ? null : co === '__none' ? '' : co;
    const base = app.payBase || st.settings.payrollDays || 26;
    const nav = Payroll.build(st, { company: coOpt, year: app.payYear, month: app.payMonth, baseDays: base, includeFormer: !!app.payFormer }, now);
    const key = r => r.id + '|' + app.payYear + '-' + String(app.payMonth + 1).padStart(2, '0');
    const manual = (r, f, type) => {
      const i = h('input', { type: type || 'number', step: type ? null : 'any', value: r[f] === '' || r[f] == null ? '' : r[f], style: 'min-width:84px;padding:6px 8px' });
      i.addEventListener('change', () => { const v = type ? i.value.trim() : (i.value === '' ? null : parseFloat(i.value)); app.store.append('payroll.set', key(r), { [f]: v }, ''); });
      return i;
    };
    const man = r => (st.payroll.get(key(r)) || {}).obs || '';
    const heads = nav.columns.filter(c => c[0] !== 'blank');
    const colsOut = nav.columns.map(c => c[0]);
    const file = 'navette-' + (co === '__all' ? 'toutes' : co === '__none' ? 'sans-societe' : co.toLowerCase().replace(/[^a-z0-9]+/g, '-')) + '-' + app.payYear + '-' + String(app.payMonth + 1).padStart(2, '0');
    const monthInput = h('input', { type: 'month', value: app.payYear + '-' + String(app.payMonth + 1).padStart(2, '0') });
    monthInput.addEventListener('change', () => { if (!monthInput.value) return; app.payYear = +monthInput.value.slice(0, 4); app.payMonth = +monthInput.value.slice(5, 7) - 1; render(); });
    const sel = h('select', null, companies.map(c => h('option', { value: c, selected: c === co }, c)), companies.length > 1 ? h('option', { value: '__all', selected: co === '__all' }, 'Toutes sociétés') : null, hasNone ? h('option', { value: '__none', selected: co === '__none' }, 'Sans société') : null);
    sel.addEventListener('change', () => { app.payCompany = sel.value; render(); });
    const baseIn = h('input', { type: 'number', min: '1', max: '31', value: base, style: 'max-width:100px' });
    baseIn.addEventListener('change', () => { app.payBase = Math.max(1, Math.min(31, parseInt(baseIn.value, 10) || 26)); render(); });
    const body = nav.rows.map(r => h('tr', null,
      nav.columns.filter(c => c[0] !== 'blank').map(([k]) => {
        if (Payroll.MANUAL.includes(k)) return h('td', null, manual(r, k));
        if (k === 'obs') return h('td', { style: 'min-width:220px' }, h('div', { class: 'muted' }, r.obs.replace(man(r), '').replace(/ · $/, '')), manual({ obs: man(r), id: r.id }, 'obs', 'text'));
        const v = Payroll.cellText(k, r[k]);
        return h('td', { class: ['seniority', 'matricule', 'worked', 'cp', 'absence', 'cumul', 'salaryNet', 'bonusAttendance', 'bonusPerf'].includes(k) ? 'n' : '' }, k === 'worked' || k === 'cp' || k === 'absence' ? h('b', null, v) : v);
      })));
    return h('div', null,
      h('div', { class: 'top' }, h('div', null, h('h1', null, 'Navette de paie'), h('p', { class: 'sub' }, 'Générée d\'après vos congés et absences, sur le modèle « Navette de Paie » (un onglet par mois et par société)')),
        h('div', { class: 'actions', style: 'margin-top:0' },
          h('button', { onclick: guard(async () => { try { await navigator.clipboard.writeText(Payroll.toTsv(nav)); toast('Copié : collez dans la cellule A1 de l\'onglet Google Sheets'); } catch (e) { throw new Error('Copie impossible dans ce navigateur : utilisez le téléchargement CSV'); } }) }, 'Copier pour Google Sheets'),
          h('button', { class: 'primary', onclick: () => { const a = h('a', { href: URL.createObjectURL(new Blob([Payroll.toCsv(nav)], { type: 'text/csv;charset=utf-8' })), download: file + '.csv' }); document.body.appendChild(a); a.click(); a.remove(); toast('Fichier téléchargé : ' + file + '.csv'); } }, 'Télécharger (CSV Excel)'))),
      h('div', { class: 'card' }, h('div', { class: 'row' }, field('Société', sel), field('Mois', monthInput), field('Jours payés par mois (base)', baseIn),
          h('div', null, bySwitch('Inclure les salariés non actifs', !!app.payFormer, v => { app.payFormer = v; render(); }))),
        h('p', { class: 'muted', style: 'margin:8px 0 0' }, nav.rows.length + ' salarié(s) · ' + nav.label + ' · ' + Payroll.MONTHS[app.payMonth] + ' ' + app.payYear)),
      h('div', { class: 'card' }, nav.rows.length ? table(heads.map(c => ({ t: c[1], n: ['seniority', 'matricule', 'salaryNet', 'bonusAttendance', 'bonusPerf', 'worked', 'cp', 'absence', 'cumul'].includes(c[0]) })), body) : h('div', { class: 'muted' }, 'Aucun salarié pour cette sélection.'),
        h('p', { class: 'muted', style: 'margin:12px 0 0' }, 'Jours travaillés = base − congés payés − absences − maladie − récupération − autres congés (une arrivée ou un départ en cours de mois est proratisé du lundi au samedi). Absence = absences injustifiées et congés sans solde (une absence en heures est convertie à ' + (st.settings.hoursPerDay || 8) + ' h par jour). Congés cumulés = solde de congés en fin de mois. Les colonnes de saisie (extra, dimanche, samedi, avance, autre retenue, remarque) sont conservées dans le journal. Salaire et primes se renseignent dans la fiche salarié (section Paie).')));
  }

  // ---------- calendrier (mois / année) ----------
  function viewCalendar() {
    const st = app.store.state();
    if (app.calYear == null) { app.calYear = app.today.getUTCFullYear(); app.calMonth = app.today.getUTCMonth(); }
    const mode = app.calMode, y = app.calYear, m = app.calMonth;
    const from = mode === 'year' ? Dates.utc(y, 0, 1) : Dates.utc(y, m, 1);
    const to = mode === 'year' ? Dates.utc(y, 11, 31) : Dates.endOfMonth(y, m);
    const fromIso = Dates.iso(from), toIso = Dates.iso(to);
    const prefix = mode === 'year' ? y + '-' : y + '-' + String(m + 1).padStart(2, '0') + '-';

    const calF = app.calFilter || 'active';
    const former = new Set(employeesInfo().filter(x => x.former).map(x => x.e.id));
    const emps = Array.from(st.employees.values()).sort(byMat).filter(e => !(e.hire && e.hire > toIso) && !(e.exit && e.exit < fromIso))
      .filter(e => calF === 'all' || (calF === 'former' ? former.has(e.id) : !former.has(e.id)));
    const idx = new Map();
    for (const a of st.absences.values()) {
      if (!Projection.isValid(a)) continue;
      const mm = idx.get(a.empId) || new Map();
      const hs = new Set(a.half || []);
      a.dates.forEach(d => mm.set(d, { abs: a, code: TYPES[a.type].code, cp: a.type === 'CP', half: hs.has(d), w: hs.has(d) ? 0.5 : 1 }));
      idx.set(a.empId, mm);
    }
    const days = [];
    for (let t = from.getTime(); t <= to.getTime(); t += 86400000) days.push(new Date(t));

    const head1 = [], head2 = [];
    if (mode === 'year') {
      head1.push(h('th', { class: 'name', rowspan: 2 }, 'Salarié'), h('th', { class: 'tot', rowspan: 2, title: 'Jours de congé annuel pris dans l\'année' }, 'CP'));
      for (let k = 0; k < 12; k++) head1.push(h('th', { class: 'mth', colspan: Dates.endOfMonth(y, k).getUTCDate() }, MONTHS[k]));
    } else {
      head1.push(h('th', { class: 'name' }, ''), h('th', { class: 'tot' }, ''));
      days.forEach(d => head1.push(h('th', { class: Dates.isWorkday(d) ? '' : 'we' }, WD[d.getUTCDay()])));
      head2.push(h('th', { class: 'name' }, 'Salarié'), h('th', { class: 'tot', title: 'Jours de congé annuel pris dans le mois' }, 'CP'));
    }
    days.forEach(d => {
      const dIso = Dates.iso(d), isH = st.holidays.has(dIso) && Dates.isWorkday(d);
      const th = h('th', { class: (isH ? 'hol' : Dates.isWorkday(d) ? '' : 'we') + (dIso === todayIso() ? ' today' : ''), title: isH ? st.holidays.get(dIso) || 'Jour férié' : null }, d.getUTCDate());
      head2.push(th);
    });

    const body = emps.map(e => {
      const mm = idx.get(e.id) || new Map();
      let cp = 0, oth = 0;
      for (const [d, a] of mm) if (d.startsWith(prefix)) { if (a.cp) cp += a.w; else oth += a.w; }
      const cells = days.map(d => {
        const iso = Dates.iso(d);
        const a = mm.get(iso);
        const off = (e.hire && iso < e.hire) || (e.exit && iso > e.exit);
        if (a) return h('td', { class: 't-' + a.abs.type + (a.half ? ' half' : ''), title: TYPES[a.abs.type].label + ' · ' + Dates.fr(a.abs.start) + ' → ' + Dates.fr(a.abs.end) + ' (' + fmt(a.abs.days) + ' j)' + (a.half ? ' · demi-journée' : ''), onclick: () => { app.keepAbsForm = true; app.absForm = { abs: a.abs }; go('employee/' + encodeURIComponent(e.id)); } }, a.abs.hours ? fmt(a.abs.hours) + 'h' : a.code);
        if (off) return h('td', { class: 'off' });
        if (!Dates.isWorkday(d)) return h('td', { class: 'we' });
        if (st.holidays.has(iso)) return h('td', { class: 'hol', title: (st.holidays.get(iso) || 'Jour férié') + ' (férié)' }, 'F');
        return h('td', { class: 'free', title: 'Ajouter une absence le ' + Dates.fr(iso), onclick: () => { app.keepAbsForm = true; app.absForm = { new: true, prefill: { start: iso, end: iso } }; go('employee/' + encodeURIComponent(e.id)); } });
      });
      return h('tr', null, h('td', { class: 'name', title: e.name }, h('a', { href: '#/employee/' + encodeURIComponent(e.id) }, e.name)), h('td', { class: 'tot' + (cp ? '' : ' dim') }, fmt(cp)), cells);
    });

    const shift = k => () => {
      if (mode === 'year') app.calYear += k;
      else { let mm = app.calMonth + k, yy = app.calYear; if (mm < 0) { mm = 11; yy--; } if (mm > 11) { mm = 0; yy++; } app.calMonth = mm; app.calYear = yy; }
      render();
    };
    const wrap = h('div', { class: 'card cal ' + mode },
      emps.length ? h('table', null, h('thead', null, h('tr', null, head1), mode === 'month' ? h('tr', null, head2) : h('tr', null, head2)), h('tbody', null, body)) : h('div', { class: 'muted' }, 'Aucun salarié sur cette période.'),
      h('div', { class: 'legend' },
        Object.keys(TYPES).map(k => h('span', null, h('i', { class: 'sw-' + k }), TYPES[k].code + ' ' + TYPES[k].label)),
        h('span', null, h('i', { class: 'sw-hol' }), 'F jour férié'), h('span', null, h('i', { style: 'background:var(--sand-soft)' }), 'week-end'),
        h('span', null, 'Cliquez sur une case libre pour ajouter une absence, sur une absence pour la modifier.')));
    if (mode === 'year' && y === app.today.getUTCFullYear()) setTimeout(() => { const t = wrap.querySelector('th.today'); if (t) wrap.scrollLeft = Math.max(0, t.offsetLeft - wrap.clientWidth / 2); }, 0);
    return h('div', null,
      h('div', { class: 'top' }, h('div', null, h('h1', null, 'Calendrier'), h('p', { class: 'sub' }, mode === 'year' ? 'Année ' + y : MONTHS[m] + ' ' + y)),
        h('div', { class: 'actions', style: 'margin-top:0;align-items:center' },
          seg([['active', 'Actifs'], ['former', 'Non actifs'], ['all', 'Tous']], calF, k => { app.calFilter = k; render(); }, 'Salariés'),
          seg([['month', 'Mois'], ['year', 'Année']], mode, k => { app.calMode = k; render(); }, 'Affichage'),
          h('button', { onclick: shift(-1), 'aria-label': 'Précédent' }, '←'),
          h('button', { onclick: () => { app.calYear = app.today.getUTCFullYear(); app.calMonth = app.today.getUTCMonth(); render(); } }, 'Aujourd\'hui'),
          h('button', { onclick: shift(1), 'aria-label': 'Suivant' }, '→'))),
      wrap);
  }

  // ---------- import initial ----------
  function readFile(f) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsText(f); }); }
  // Plusieurs sources « salariés » peuvent se compléter (feuille Google + export de bulletins, par exemple)
  function setStaff(key, data) {
    const parts = app.importSources.staffParts = app.importSources.staffParts || {};
    parts[key] = data;
    const all = Object.keys(parts).sort((a, b) => (a === 'google' ? -1 : b === 'google' ? 1 : 0)).map(k => parts[k]);
    const contracts = {};
    all.forEach(p => Object.keys(p.contracts).forEach(c => { contracts[c] = (contracts[c] || 0) + p.contracts[c]; }));
    app.importSources.staff = {
      employees: all.flatMap(p => p.employees), contracts,
      columns: Object.assign({}, ...all.slice().reverse().map(p => p.columns)),
      unknownHeaders: Array.from(new Set(all.flatMap(p => p.unknownHeaders)))
    };
  }
  function setSource(det, name) {
    if (det.role === 'list') app.importSources.list = det.data;
    else if (det.role === 'staff') setStaff(name || 'fichier', det.data);
    else if (det.role === 'reliq') app.importSources.reliq = det.data;
    else if (det.role === 'calendar') app.importSources.calendars[det.year] = det.data;
    else return false;
    return true;
  }

  function viewImport() {
    const src = app.importSources;
    const years = Object.keys(src.calendars).sort();
    const populated = app.store.state().employees.size > 0;
    const status = h('div', null,
      h('div', null, src.list ? '✓ Liste du personnel : ' + src.list.employees.length + ' salariés' : '○ Liste du personnel (Matricule / Employé / Date d\'entrée) — facultative si la fiche des salariés a matricule et date d\'entrée'),
      h('div', null, src.staff ? '✓ Fiche des salariés : ' + src.staff.employees.length + ' lignes' : '○ Fiche des salariés (colonne Contrat, CIN, CNSS…)'),
      h('div', null, src.reliq ? '✓ Feuille de calcul brut (reliquats) : ' + src.reliq.employees.length + ' lignes' : '○ Feuille de calcul brut (reliquats) — facultative mais utile pour le reliquat de départ'),
      h('div', null, years.length ? '✓ Calendriers : ' + years.join(', ') : '○ Calendriers de congés (un par année)'));
    const input = h('input', { type: 'file', multiple: true, accept: '.csv,text/csv' });
    const rep = app.importPlan ? importReport(app.importPlan) : null;
    return h('div', null, h('h1', null, 'Import initial des feuilles'),
      h('p', { class: 'sub' }, 'Les feuilles servent uniquement à démarrer : une fois importées, le suivi se fait dans le portail. Le portail affiche d\'abord ce qui changerait, vous validez, et vos corrections manuelles ne sont jamais écrasées.'),
      populated ? h('div', { class: 'alert' }, 'Le portail contient déjà des données et fait désormais foi. Un nouvel import ne devrait servir qu\'à rattraper un oubli : relisez bien l\'analyse avant d\'appliquer.') : null,
      sourcesCard(),
      h('div', { class: 'card' }, h('h2', null, '1. Charger les données'),
        h('p', { class: 'muted' }, 'Depuis des fichiers CSV (Google Sheets → Fichier → Télécharger → CSV, un onglet par fichier ; le type de fichier est reconnu automatiquement) :'),
        input,
        h('div', { class: 'actions' },
          h('button', { onclick: guard(async () => {
            if (!input.files.length) throw new Error('Choisissez un ou plusieurs fichiers CSV');
            const notes = [];
            for (const f of input.files) {
              const det = Sheets.detect(Csv.parse(await readFile(f)));
              if (!setSource(det, f.name)) notes.push(f.name + ' : type de fichier non reconnu');
            }
            if (notes.length) toast(notes.join(' · '), true);
            app.importPlan = null; render();
          }) }, 'Lire les fichiers'),
          h('button', { onclick: guard(fetchFromGoogle) }, 'Lire depuis Google Sheets')),
        h('div', { style: 'margin-top:12px' }, status)),
      h('div', { class: 'card' }, h('h2', null, '2. Analyser les changements'),
        h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: guard(async () => { const missing = (!src.list && !src.staff) || !src.reliq || !Object.keys(src.calendars).length;
            if (missing) { // complète depuis les feuilles Google ce qui n'a pas été chargé
              try { await fetchFromGoogle(); }
              catch (e) { if (!src.list && !src.staff) throw e; toast('Feuilles Google non lues (' + e.message + ') : analyse avec les fichiers chargés', true); }
            }
            app.importPlan = Importer.plan({ list: app.importSources.list, staff: app.importSources.staff, reliq: app.importSources.reliq, calendars: Object.values(app.importSources.calendars) }, app.store.state(), app.today); render(); }) }, 'Analyser')),
        rep),
      app.importPlan && app.importPlan.changes ? h('div', { class: 'card' }, h('h2', null, '3. Appliquer'),
        h('p', null, app.importPlan.changes + ' changement(s) seront ajoutés au journal. Rien n\'est supprimé : tout reste annulable par une correction.'),
        h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: guard(async () => {
          if (populated && !confirm('Le portail est déjà votre référence de suivi. Appliquer cet import peut ajouter ou retirer des congés d\'après les feuilles. Continuer ?')) return;
          app.store.appendMany(app.importPlan.events); toast('Import appliqué'); app.importPlan = null; go('employees');
        }) }, 'Appliquer l\'import'))) : null);
  }

  const sheetUrl = (id, gid) => id ? 'https://docs.google.com/spreadsheets/d/' + id + '/edit?gid=' + gid : '';
  function parseSheetUrl(v) {
    v = (v || '').trim();
    if (!v) return null;
    const m = v.match(/\/spreadsheets\/d\/([\w-]+)/);
    if (!m) throw new Error('Lien Google Sheets non reconnu : ' + v.slice(0, 50));
    const g = v.match(/[#?&]gid=(\d+)/);
    return { id: m[1], gid: g ? g[1] : '0' };
  }
  function sourcesCard() {
    const s = app.store.state().settings.sources;
    const inp = (val, ph) => h('input', { value: val, placeholder: ph || 'https://docs.google.com/spreadsheets/d/…/edit?gid=…' });
    const staff = inp(sheetUrl(s.staffSheetId, s.staffGid));
    const list = inp(sheetUrl(s.listSheetId, s.listGid)), reliq = inp(sheetUrl(s.reliqSheetId, s.reliqGid));
    const years = Object.keys(s.calendarGids).sort();
    const cals = years.map(y => [y, inp(sheetUrl(s.calendarSheetId, s.calendarGids[y]))]);
    const newY = h('input', { type: 'number', placeholder: 'Année (ex. 2027)', style: 'max-width:160px' }), newU = inp('');
    return h('div', { class: 'card' }, h('h2', null, 'Où sont vos feuilles ?'),
      h('p', { class: 'muted' }, 'Collez le lien de chaque onglet (copié depuis la barre d\'adresse de Google Sheets, avec « gid= » à la fin). Le compte Google connecté doit avoir accès aux classeurs. Les calendriers doivent tous être dans le même classeur.'),
      field('Fiche des salariés (colonne Contrat : actif ou non, CIN, CNSS…)', staff),
      field('Liste du personnel (Matricule / Employé / Date d\'entrée)', list),
      field('Calcul brut (reliquats)', reliq),
      cals.map(([y, i]) => field('Calendrier ' + y, i)),
      h('div', { class: 'row' }, field('Ajouter une année', newY), field('Lien de l\'onglet', newU)),
      h('div', { class: 'actions' },
        h('button', { onclick: guard(async () => {
          const L = parseSheetUrl(list.value), R = parseSheetUrl(reliq.value), S = parseSheetUrl(staff.value);
          if (!L && !S) throw new Error('Indiquez le lien de la fiche des salariés ou de la liste du personnel');
          const cg = {}; let calId = null;
          const add = (y, u) => { const p = parseSheetUrl(u.value); if (!p) return; if (calId && calId !== p.id) throw new Error('Les calendriers doivent être dans le même classeur'); calId = p.id; cg[y] = p.gid; };
          cals.forEach(([y, i]) => add(y, i));
          if (newU.value.trim()) { if (!/^\d{4}$/.test(newY.value)) throw new Error('Indiquez l\'année du calendrier ajouté'); add(newY.value, newU); }
          if (!calId) throw new Error('Au moins un calendrier est requis');
          app.store.append('settings.set', 'settings', { sources: { staffSheetId: S ? S.id : '', staffGid: S ? S.gid : '0', listSheetId: L ? L.id : '', listGid: L ? L.gid : '0', reliqSheetId: R ? R.id : '', reliqGid: R ? R.gid : '0', calendarSheetId: calId, calendarGids: cg } }, 'Sources d\'import modifiées');
          toast('Sources enregistrées');
        }) }, 'Enregistrer les sources'),
        app.auth ? h('span', { class: 'chip import' }, 'Google connecté')
          : h('button', { onclick: guard(connectGoogle) }, 'Se connecter à Google')));
  }
  async function connectGoogle() {
    const cid = lsGet('rh.clientId');
    if (!cid) throw new Error('Saisissez d\'abord l\'ID client Google dans Paramètres');
    app.auth = Sync.createGoogleAuth(cid, SCOPES);
    await app.auth.getToken(true);
    toast('Google connecté'); render();
  }

  async function fetchFromGoogle() {
    if (!app.auth) await connectGoogle();
    const s = app.store.state().settings.sources;
    const hint = e => /\b(403|404)\b/.test(e.message) ? e.message + ' — classeur non partagé avec ce compte, ou API Google Sheets non activée dans votre projet Google Cloud' : e.message;
    const get = async (id, gid) => { try { return await Sheets.fetchRowsViaApi(app.auth.getToken, id, gid); } catch (e) { throw new Error(hint(e)); } };
    if (s.staffSheetId) {
      try { setStaff('google', Sheets.parseStaffRows(await get(s.staffSheetId, s.staffGid))); }
      catch (e) { toast('Fiche des salariés : ' + e.message, true); }
    }
    if (s.listSheetId) {
      try { const list = Sheets.detect(await get(s.listSheetId, s.listGid)); if (list.role === 'list' || list.role === 'staff') app.importSources.list = list.role === 'list' ? list.data : { employees: list.data.employees.filter(x => x.matricule != null && x.hire).map(x => ({ matricule: x.matricule, name: x.name, hire: x.hire })) }; else throw new Error('format inattendu'); }
      catch (e) { if (!app.importSources.staff) throw new Error('Liste du personnel : ' + e.message); toast('Liste du personnel : ' + e.message, true); }
    }
    if (!app.importSources.list && !app.importSources.staff) throw new Error('Aucune feuille de salariés lue');
    if (s.reliqSheetId) try { const r = Sheets.detect(await get(s.reliqSheetId, s.reliqGid)); if (r.role === 'reliq') app.importSources.reliq = r.data; } catch (e) { toast('Reliquats : ' + e.message, true); }
    for (const y of Object.keys(s.calendarGids)) {
      try { const c = Sheets.detect(await get(s.calendarSheetId, s.calendarGids[y])); if (c.role === 'calendar') app.importSources.calendars[c.year] = c.data; }
      catch (e) { toast('Calendrier ' + y + ' : ' + e.message, true); }
    }
    app.importPlan = null; toast('Feuilles lues depuis Google Sheets'); render();
  }

  function importReport(plan) {
    const r = plan.report;
    const list = (title, arr, cls) => arr.length ? h('details', { open: arr.length <= 6 }, h('summary', null, title + ' (' + arr.length + ')'), arr.map(x => h('div', { class: cls ? 'alert ' + cls : '' }, x))) : null;
    const sf = r.staff;
    const settings = app.store.state().settings;
    const staffBox = sf ? h('div', { class: 'card', style: 'box-shadow:none;border:1px solid var(--line)' }, h('h2', null, 'Fiche des salariés'),
      h('div', null, sf.counts.actifs + ' actif(s) · ' + sf.counts.sortis + ' sorti(s)' + (sf.counts.aPreciser ? ' · ' + sf.counts.aPreciser + ' à préciser (type de contrat inconnu)' : '') + ' sur ' + sf.total + ' ligne(s)'),
      h('p', { class: 'muted', style: 'margin:8px 0 4px' }, 'Types de contrat trouvés (réglables ensuite dans Salariés → Types de contrat) :'),
      Object.keys(sf.contracts).map(c => { const a = Projection.contractActive(settings, c === '(vide)' ? '' : c); return h('span', { class: 'chip ' + (a === true ? 'ok' : a === false ? 'bad' : 'warnc') }, c + ' · ' + sf.contracts[c] + ' → ' + (a === true ? 'actif' : a === false ? 'sorti' : 'à préciser')); }),
      h('p', { class: 'muted', style: 'margin:10px 0 4px' }, 'Colonnes reconnues : ' + Object.keys(sf.columns).map(k => sf.columns[k].label + ' (« ' + sf.columns[k].header + ' »)').join(', ')),
      sf.unknownHeaders.length ? h('p', { class: 'muted', style: 'margin:0' }, 'Colonnes non utilisées : ' + sf.unknownHeaders.join(', ')) : null) : null;
    return h('div', null,
      staffBox,
      plan.changes ? null : h('div', { class: 'alert ok' }, 'Rien à importer : le portail est déjà à jour avec les feuilles.'),
      list('Fiches complétées (CIN, CNSS, contrat…)', r.profiles),
      list('Historique des reliquats avant ' + settings.startYear + ' (feuille de calcul brut)', r.history),
      list('Salariés à créer', r.newEmployees), list('Salariés à mettre à jour', r.changedEmployees), list('Reliquats de départ', r.openings),
      list('Absences à ajouter', r.addedAbsences), list('Absences à retirer (retirées de la feuille)', r.removedAbsences),
      r.holidays ? h('div', null, r.holidays + ' jour(s) férié(s) à ajouter') : null,
      list('Désaccords : vos corrections sont conservées', r.conflicts, 'bad'),
      list('Avertissements', r.warnings, ''),
      (r.ignored.D || Object.keys(r.ignored.other).length) ? h('div', { class: 'muted' }, 'Ignorés : ' + [r.ignored.D ? r.ignored.D + ' « D » (démission)' : null].concat(Object.keys(r.ignored.other).map(k => r.ignored.other[k] + ' « ' + k + ' » (code non reconnu)')).filter(Boolean).join(', ') + '.') : null);
  }

  // ---------- règles & fériés ----------
  const RULE_FIELDS = [['baseAnnual', 'Jours par an', '0.5'], ['seniorityStep', 'Tranche d\'ancienneté (ans)', '1'], ['seniorityBonus', 'Jours par tranche', '0.5'], ['maxAnnual', 'Plafond annuel', '0.5']];
  function viewRules() {
    const st = app.store.state();
    const cur = Rules.rulesAt(st.rules, todayIso());
    // Le brouillon survit aux rafraîchissements de l'écran (simulation, synchro)
    const dr = app.ruleDraft;
    const val = dr ? dr.values : cur;
    const f = {};
    RULE_FIELDS.forEach(([k, , step]) => { f[k] = h('input', { type: 'number', step, value: val[k] }); });
    f.method = h('select', null, Object.keys(Rules.METHOD_LABELS).map(k => h('option', { value: k, selected: val.seniorityMethod === k }, Rules.METHOD_LABELS[k])));
    f.mode = h('select', null, h('option', { value: 'entry', selected: val.monthMode === 'entry' }, 'Le mois d\'entrée compte en entier'), h('option', { value: 'completed', selected: val.monthMode === 'completed' }, 'Mois révolus seulement'));
    f.carry = h('select', null, Object.keys(Rules.CARRY_LABELS).map(k => h('option', { value: k, selected: (val.carryLimit || 'none') === k }, Rules.CARRY_LABELS[k])));
    f.from = h('input', { type: 'date', value: dr ? dr.effectiveFrom : Dates.iso(Dates.utc(app.today.getUTCFullYear(), 0, 1)) });
    f.label = h('input', { placeholder: 'Intitulé (ex. Prorata à l\'anniversaire)', value: dr ? dr.label : '' });
    f.reason = h('input', { placeholder: 'Motif du changement (facultatif)', value: dr ? dr.reason : '' });
    const draft = () => ({
      effectiveFrom: f.from.value, label: f.label.value.trim(), reason: f.reason.value.trim(),
      values: { baseAnnual: parseFloat(f.baseAnnual.value), seniorityStep: parseFloat(f.seniorityStep.value), seniorityBonus: parseFloat(f.seniorityBonus.value), maxAnnual: parseFloat(f.maxAnnual.value), seniorityMethod: f.method.value, monthMode: f.mode.value, carryLimit: f.carry.value }
    });
    return h('div', null, h('h1', null, 'Règles & jours fériés'),
      h('p', { class: 'sub' }, 'Chaque changement de règle est daté, tracé, et simulé avant application.'),
      h('div', { class: 'card' }, h('h2', null, 'Règles en vigueur au ' + Dates.fr(app.today)),
        h('div', null, fmt(cur.baseAnnual) + ' j/an · +' + fmt(cur.seniorityBonus) + ' j par tranche de ' + cur.seniorityStep + ' ans (plafond ' + fmt(cur.maxAnnual) + ' j) · ancienneté : ' + Rules.METHOD_LABELS[cur.seniorityMethod] + ' · ' + (cur.monthMode === 'entry' ? 'mois d\'entrée compté' : 'mois révolus') + ' · ' + Rules.CARRY_LABELS[cur.carryLimit || 'none']),
        h('p', { class: 'muted' }, 'Congés décomptés du lundi au vendredi, hors jours fériés. Barème issu du Code du travail marocain (loi 65-99) : à faire valider par votre conseil juridique.'),
        st.rules.length > 1 ? table(['Effet', 'Intitulé', 'Motif'], st.rules.filter(r => !r.base).map(r => h('tr', null, h('td', null, Dates.fr(r.effectiveFrom)), h('td', null, r.label || Rules.METHOD_LABELS[r.values.seniorityMethod]), h('td', null, r.reason)))) : null),
      h('div', { class: 'card' }, h('h2', null, 'Modifier les règles'),
        h('div', { class: 'row' }, RULE_FIELDS.map(([k, l]) => field(l, f[k])), field('Ancienneté appréciée', f.method), field('Prorata année d\'entrée', f.mode), field('Report des congés non pris', f.carry)),
        h('div', { class: 'row' }, field('À partir du', f.from), field('Intitulé', f.label), field('Motif', f.reason)),
        h('div', { class: 'actions' },
          h('button', { onclick: guard(async () => {
            const d = draft();
            if (!d.effectiveFrom) throw new Error('Date d\'effet requise');
            if (Object.values(d.values).some(v => typeof v === 'number' && isNaN(v))) throw new Error('Valeurs invalides');
            app.ruleDraft = d;
            app.sim = { data: d, rows: Projection.simulateRule(app.store.events, d, app.today) }; render();
          }) }, 'Simuler l\'impact'),
          app.sim ? h('button', { class: 'primary', onclick: guard(async () => {
            // On applique exactement ce qui a été simulé, complété par le motif saisi depuis
            const d = Object.assign({}, app.sim.data, { reason: f.reason.value.trim(), label: f.label.value.trim() });
            app.store.append('rule.set', 'rule', d, d.reason); app.sim = null; app.ruleDraft = null; toast('Règles appliquées à partir du ' + Dates.fr(d.effectiveFrom));
          }) }, 'Appliquer ces règles') : null),
        app.sim ? h('div', { style: 'margin-top:14px' }, h('h2', null, 'Impact simulé (à partir du ' + Dates.fr(app.sim.data.effectiveFrom) + ')'),
          table(['Mat.', 'Salarié', { t: 'Écart solde à ce jour', n: true }, { t: 'Écart fin d\'année', n: true }, { t: 'Nouveau solde', n: true }], app.sim.rows.map(r => h('tr', null, h('td', null, r.matricule), h('td', null, r.name), h('td', { class: 'n ' + (r.deltaAjd < 0 ? 'neg' : r.deltaAjd > 0 ? 'pos' : 'muted') }, r.deltaAjd ? signed(r.deltaAjd) : '0'), h('td', { class: 'n' }, r.deltaYearEnd ? signed(r.deltaYearEnd) : '0'), h('td', { class: 'n' }, fmt(r.soldeAjdAfter))))),
          h('p', { class: 'muted' }, 'Aucune donnée n\'est modifiée tant que vous n\'avez pas cliqué sur « Appliquer ».')) : null),
      holidaysCard());
  }

  const KIND_LABEL = k => k === 'manual' ? 'Saisi' : k === 'table' ? 'Tableau' : k === 'import' ? 'Calendrier importé' : String(k).split('+').map(x => x === 'fr' ? 'France' : x === 'ma' ? 'Maroc' : x).join(' + ');
  function holidaysCard() {
    const st = app.store.state();
    const hr = st.settings.holidayRules, s = st.settings.sources;
    const year = app.holYear || String(app.today.getUTCFullYear());
    const years = []; for (let y = st.settings.startYear; y <= app.today.getUTCFullYear() + 2; y++) years.push(String(y));
    const hols = Array.from(st.holidays.keys()).filter(d => d.startsWith(year)).sort();
    const hf = { date: h('input', { type: 'date' }), label: h('input', { placeholder: 'ex. Aïd al-Fitr' }) };
    const paste = h('textarea', { placeholder: 'Collez ici votre tableau (une ligne par fête : date + nom, séparés par tabulation, « ; » ou espace).\nex. 20/03/2026   Aïd al-Fitr\n      27 mai 2026 ; Aïd al-Adha' });
    const link = h('input', { value: sheetUrl(s.holidaySheetId, s.holidayGid), placeholder: 'Lien de l\'onglet Google Sheets du tableau des fêtes' });
    const apply = items => {
      const have = st.holidays;
      const fresh = items.filter(i => have.get(i.date) !== i.label);
      if (!items.length) throw new Error('Aucune date reconnue dans le tableau (formats : 20/03/2026, 2026-03-20, 20 mars 2026)');
      fresh.forEach(i => app.store.append('holiday.set', i.date, { label: i.label, kind: 'table' }, 'Tableau des jours fériés'));
      toast(fresh.length + ' jour(s) férié(s) ajouté(s) ou mis à jour (' + (items.length - fresh.length) + ' déjà à jour)');
    };
    const setRule = (k, v) => app.store.append('settings.set', 'settings', { holidayRules: Object.assign({}, hr, { [k]: v }) }, 'Jours fériés programmés : ' + (k === 'fr' ? 'France' : 'Maroc (civils)') + (v ? ' activés' : ' désactivés'));
    return h('div', { class: 'card' }, h('h2', null, 'Jours fériés'),
      h('p', { class: 'muted' }, 'Les jours fériés ne sont pas décomptés des congés (lundi-vendredi). Ils s\'affichent en jaune dans le calendrier.'),
      bySwitch('Programmer automatiquement les jours fériés français (chaque année)', !!hr.fr, v => setRule('fr', v)),
      bySwitch('Programmer les fêtes civiles marocaines à date fixe (11 janvier, 30 juillet, 14, 20 et 21 août, 6 et 18 novembre)', !!hr.maCivil, v => setRule('maCivil', v)),
      h('h3', { style: 'margin:16px 0 4px' }, 'Fêtes religieuses marocaines (calendrier hijri)'),
      h('p', { class: 'muted', style: 'margin:0 0 8px' }, 'Leurs dates changent chaque année : indiquez votre tableau, par lien Google Sheets ou en le collant.'),
      field('Lien du tableau (Google Sheets)', link),
      h('div', { class: 'actions' },
        h('button', { onclick: guard(async () => {
          const p = parseSheetUrl(link.value);
          if (!p) throw new Error('Collez le lien de l\'onglet');
          app.store.append('settings.set', 'settings', { sources: { holidaySheetId: p.id, holidayGid: p.gid } }, 'Source du tableau des fériés');
          if (!app.auth) await connectGoogle();
          apply(Holidays.parseTable(await Sheets.fetchRowsViaApi(app.auth.getToken, p.id, p.gid)));
        }) }, 'Enregistrer le lien et lire le tableau')),
      field('…ou coller le tableau', paste),
      h('div', { class: 'actions' }, h('button', { onclick: guard(async () => apply(Holidays.parseTable(paste.value.split(/\r?\n/)))) }, 'Importer le tableau collé')),
      h('h3', { style: 'margin:16px 0 4px' }, 'Ajouter un jour'),
      h('div', { class: 'row' }, field('Date', hf.date), field('Libellé', hf.label), h('div', null, h('button', { onclick: guard(async () => { if (!hf.date.value) throw new Error('Date requise'); app.store.append('holiday.set', hf.date.value, { label: hf.label.value.trim(), kind: 'manual' }, 'Férié ajouté'); toast('Jour férié ajouté'); }) }, 'Ajouter'))),
      h('div', { class: 'top', style: 'margin:16px 0 6px;align-items:center' }, h('h3', { style: 'margin:0' }, hols.length + ' jour(s) en ' + year),
        seg(years.map(y => [y, y]), year, y => { app.holYear = y; render(); }, 'Année')),
      hols.length ? table(['Date', 'Jour', 'Libellé', 'Origine', ''], hols.map(d => h('tr', null, h('td', null, Dates.fr(d)),
        h('td', { class: 'muted' }, ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'][Dates.parse(d).getUTCDay()]), h('td', null, st.holidays.get(d)),
        h('td', null, h('span', { class: 'chip' }, KIND_LABEL(st.holidayKinds.get(d)))),
        h('td', { class: 'n' }, h('button', { class: 'small danger', onclick: () => app.store.append('holiday.del', d, {}, 'Férié supprimé') }, 'Supprimer'))))) : h('div', { class: 'muted' }, 'Aucun jour férié pour ' + year + '.'));
  }

  // ---------- journal ----------
  function viewJournal() {
    const st = app.store.state();
    const q = h('input', { id: 'jfilter', placeholder: 'Filtrer (nom, type, motif…)', value: app.filter, oninput: e => { app.filter = e.target.value; render(); } });
    const rows = st.log.slice().reverse().filter(l => !app.filter || (l.text + ' ' + l.reason + ' ' + l.author + ' ' + l.type).toLowerCase().includes(app.filter.toLowerCase())).slice(0, 400);
    return h('div', null, h('h1', null, 'Journal d\'audit'), h('p', { class: 'sub' }, st.log.length + ' événement(s) · rien n\'est jamais effacé : une correction ajoute une ligne.'),
      h('div', { class: 'card' }, q, h('div', { style: 'margin-top:12px' }, table(['Date', 'Par', 'Événement', 'Motif'], rows.map(l => h('tr', null, h('td', { class: 'n' }, l.ts.slice(0, 16).replace('T', ' ')), h('td', null, l.author || l.device), h('td', null, l.text), h('td', { class: 'muted' }, l.reason)))))));
  }

  // ---------- paramètres : apparence, appareil, sauvegarde ----------
  function lsGet(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignoré */ } }
  const SCOPES = ['https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/spreadsheets.readonly'];

  function savedTheme() {
    const t = app.store && app.store.meta.theme;
    return Theme.sanitize(t || { name: Theme.DEFAULT_NAME, colors: Theme.PRESETS[Theme.DEFAULT_NAME].colors });
  }
  const sameTheme = (a, b) => JSON.stringify(a.colors) === JSON.stringify(b.colors);

  async function doSync(silent) {
    if (!app.vault || !app.backend) throw new Error('Connectez-vous à Google et déverrouillez le coffre');
    if (app.syncing) return;
    app.syncing = true;
    try {
      const r = await Sync.sync(app.store, app.backend, app.vault);
      app.store.meta.lastBackup = new Date().toISOString(); await app.store.saveMeta();
      if (!silent) toast('Synchronisé : ' + r.pulled + ' reçu(s), ' + r.pushed + ' envoyé(s)');
    } finally { app.syncing = false; safeRender(); }
  }

  function themeCard() {
    if (!app.themeDraft) app.themeDraft = JSON.parse(JSON.stringify(savedTheme()));
    const d = app.themeDraft;
    const saved = savedTheme();
    const warnBox = h('div', null);
    const dirtyChip = h('span', { class: 'chip lock', hidden: sameTheme(d, saved) }, 'modifications non enregistrées');
    const refresh = () => {
      warnBox.innerHTML = '';
      Theme.checks(d.colors).forEach(w => warnBox.appendChild(h('div', { class: 'alert' }, w)));
      dirtyChip.hidden = sameTheme(d, saved);
    };
    const pickers = Theme.FIELDS.map(([k, l]) => {
      const i = h('input', { type: 'color', value: d.colors[k], 'aria-label': l });
      i.addEventListener('input', () => { d.colors[k] = i.value.toUpperCase(); d.name = 'custom'; Theme.apply(d); refresh(); });
      return field(l, i);
    });
    refresh();
    const preview = h('div', { class: 'theme-preview' },
      h('div', { class: 'row', style: 'align-items:center' },
        h('div', { class: 'actions', style: 'margin:0' }, h('button', { class: 'primary', type: 'button' }, 'Principal'), h('button', { type: 'button' }, 'Secondaire')),
        h('div', null, bySwitch('Option active', true, () => {}), bySwitch('Option inactive', false, () => {})),
        h('div', null, h('div', { class: 'meta', style: 'display:flex;justify-content:space-between' }, h('span', null, 'Progression'), h('b', null, '84%')), h('div', { class: 'progress' }, h('i', { style: 'width:84%' }))),
        h('div', null, h('span', { class: 'pill-chip' }, 'Badge'), ' ', h('span', { class: 'pill-chip bad' }, 'Alerte'), ' ', h('span', { class: 'chip lock' }, 'Attention'))),
      h('div', { class: 'row', style: 'margin-top:12px;align-items:center' },
        seg([['a', 'Jour'], ['b', 'Semaine'], ['c', 'Mois']], 'a', () => {}, 'Exemple d\'onglets'),
        h('div', { class: 'toast', style: 'display:block' }, 'Notification — exemple'),
        h('div', { class: 'tile grad', style: 'min-height:0;padding:10px 14px' }, h('div', null, h('div', { class: 'lbl' }, 'Carte en dégradé'), h('div', { class: 'val' }, '540')))));
    return h('div', { class: 'card' }, h('h2', null, 'Apparence ', dirtyChip),
      h('p', { class: 'muted' }, 'Choisissez un préréglage ou ajustez chaque couleur : l\'aperçu est immédiat. Le thème n\'est conservé qu\'après « Enregistrer le thème ».'),
      seg(Object.keys(Theme.PRESETS).map(k => [k, Theme.PRESETS[k].label]), d.name, k => { app.themeDraft = { name: k, colors: Object.assign({}, Theme.PRESETS[k].colors) }; Theme.apply(app.themeDraft); render(); }, 'Préréglages'),
      h('div', { class: 'row', style: 'margin-top:8px' }, pickers),
      warnBox,
      h('div', { class: 'actions' },
        h('button', { class: 'primary', onclick: guard(async () => {
          const th = Theme.sanitize(d); app.store.meta.theme = th; Theme.saveLocal(th); await app.store.saveMeta();
          app.themeDraft = JSON.parse(JSON.stringify(th)); toast('Thème enregistré'); render();
        }) }, 'Enregistrer le thème'),
        h('button', { onclick: () => { app.themeDraft = JSON.parse(JSON.stringify(saved)); Theme.apply(saved); render(); } }, 'Annuler les modifications'),
        h('button', { onclick: () => { app.themeDraft = { name: Theme.DEFAULT_NAME, colors: Object.assign({}, Theme.PRESETS[Theme.DEFAULT_NAME].colors) }; Theme.apply(app.themeDraft); render(); } }, 'Revenir à Olive')),
      h('h2', { style: 'margin:18px 0 8px' }, 'Aperçu'), preview);
  }

  function viewSettings() {
    const m = app.store.meta;
    const f = {
      author: h('input', { value: m.author || '', placeholder: 'Votre nom (apparaît dans le journal)' }),
      client: h('input', { value: lsGet('rh.clientId'), placeholder: 'xxxx.apps.googleusercontent.com' }),
      pass: h('input', { type: 'password', placeholder: 'Phrase secrète du coffre', autocomplete: 'off' })
    };
    const unsent = app.store.unpushed().length;
    const file = h('input', { type: 'file', accept: '.json' });
    const age = lastBackupAge();
    return h('div', null, h('h1', null, 'Paramètres'),
      h('p', { class: 'sub' }, 'Apparence, identité de cet appareil et sauvegardes. Le suivi se fait dans le portail ; Google Drive sert de sauvegarde ou pour changer d\'appareil.'),
      themeCard(),
      h('div', { class: 'card' }, h('h2', null, 'Cet appareil'),
        h('div', { class: 'row' }, field('Auteur', f.author), h('div', null, h('button', { onclick: guard(async () => { m.author = f.author.value.trim(); await app.store.saveMeta(); toast('Enregistré'); render(); }) }, 'Enregistrer'))),
        h('p', { class: 'muted' }, 'Appareil ' + app.store.deviceId + ' · ' + app.store.events.length + ' événements · ' + unsent + ' non envoyé(s) vers Drive · dernière sauvegarde : ' + (m.lastBackup ? Dates.fr(m.lastBackup.slice(0, 10)) + (age ? ' (il y a ' + age + ' j)' : '') : 'jamais'))),
      h('div', { class: 'card' }, h('h2', null, 'Sauvegarde sur Google Drive'),
        app.vault ? h('div', { class: 'alert ok' }, 'Connecté et coffre déverrouillé.') : h('p', { class: 'muted' }, 'Facultatif. Étape 1 : identifiant client OAuth (voir le README). Étape 2 : se connecter. Étape 3 : phrase secrète (première fois : elle est créée ; ensuite : elle est vérifiée). Perdue, elle ne peut pas être récupérée.'),
        h('div', { class: 'row' }, field('Identifiant client Google', f.client), field('Phrase secrète', f.pass)),
        bySwitch('Synchroniser automatiquement après chaque modification (désactivé par défaut)', !!m.autoSync, async v => { m.autoSync = v; await app.store.saveMeta(); }),
        h('div', { class: 'actions' },
          h('button', { class: 'primary', onclick: guard(async () => {
            const cid = f.client.value.trim();
            if (!cid) throw new Error('Identifiant client Google requis');
            if (!f.pass.value) throw new Error('Phrase secrète requise');
            lsSet('rh.clientId', cid);
            app.auth = Sync.createGoogleAuth(cid, SCOPES);
            await app.auth.getToken(true);
            app.backend = new Sync.DriveBackend(() => app.auth.getToken(false));
            app.vault = await Sync.openVault(app.backend, window.Vault.Vault, f.pass.value);
            toast('Connecté'); await doSync(false);
          }) }, app.vault ? 'Reconnecter' : 'Se connecter et déverrouiller'),
          h('button', { onclick: guard(() => doSync(false)), disabled: !app.vault }, 'Sauvegarder / synchroniser maintenant'))),
      h('div', { class: 'card' }, h('h2', null, 'Sauvegarde manuelle'),
        h('p', { class: 'muted' }, 'Export de tout le journal en un fichier (non chiffré : à conserver en lieu sûr, par exemple dans votre dossier Drive). L\'import fusionne sans doublon.'),
        h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: exportJournal }, 'Exporter le journal')),
        h('div', { class: 'row', style: 'margin-top:12px' }, file, h('div', null, h('button', { onclick: guard(async () => {
          if (!file.files.length) throw new Error('Choisissez un fichier JSON');
          const ev = JSON.parse(await readFile(file.files[0]));
          if (!Array.isArray(ev)) throw new Error('Format invalide');
          toast(app.store.merge(ev).length + ' événement(s) ajouté(s)');
        }) }, 'Importer une sauvegarde')))),
      h('div', { class: 'card' }, h('h2', null, 'Notifications'),
        m.notifications.length ? m.notifications.map(n => h('div', { class: 'alert' + (n.read ? '' : ' bad') }, Dates.fr(n.ts.slice(0, 10)) + ' — ' + n.text)) : h('div', { class: 'muted' }, 'Aucune notification.'),
        m.notifications.length ? h('div', { class: 'actions' }, h('button', { class: 'small', onclick: () => { m.notifications.forEach(n => { n.read = true; }); app.store.saveMeta(); render(); } }, 'Tout marquer comme lu')) : null));
  }

  // Un rafraîchissement venu de la synchro ne doit jamais effacer un formulaire en cours de saisie
  function formFocused() {
    const a = document.activeElement;
    return !!(a && document.getElementById('main').contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
  }
  function safeRender() {
    if (formFocused()) { app.pendingRender = true; return; }
    app.pendingRender = false; render();
  }

  // ---------- démarrage ----------
  async function boot() {
    const p = window.indexedDB ? new window.IdbPersistence() : new MemoryPersistence();
    try { app.store = await Store.open(p); }
    catch (e) { console.error(e); toast('Stockage local indisponible : les données ne seront pas conservées', true); app.store = await Store.open(new MemoryPersistence()); }
    if (app.store.meta.theme) { const th = Theme.sanitize(app.store.meta.theme); Theme.apply(th); Theme.saveLocal(th); }
    let timer = null;
    app.store.onChange(() => {
      if (app.syncing) safeRender(); else render();
      if (app.vault && app.store.meta.autoSync && !app.syncing) { clearTimeout(timer); timer = setTimeout(() => doSync(true).catch(e => toast('Synchro : ' + e.message, true)), 4000); }
    });
    window.addEventListener('hashchange', () => {
      if (app.keepAbsForm) app.keepAbsForm = false; else app.absForm = null;
      app.newEmp = false; app.editEmp = false; app.editStaff = false; render();
    });
    document.getElementById('main').addEventListener('focusout', () => {
      setTimeout(() => { if (app.pendingRender && !formFocused()) safeRender(); }, 0);
    });
    const si = document.getElementById('search');
    const doSearch = () => { app.q = si.value; if (!['employees', 'staff'].includes(route().name)) go('employees'); else render(); };
    si.addEventListener('input', doSearch);
    si.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doSearch(); } });
    document.getElementById('searchBtn').addEventListener('click', doSearch);
    document.getElementById('bell').addEventListener('click', () => go('home'));
    window.__app = app;
    render();
  }
  boot();
})();
