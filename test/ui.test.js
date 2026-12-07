// Parcours complet dans Chromium : import réel de CSV, saisie, règles, journal, calendrier.
// Usage : node test/ui.test.js <url> <dossier-captures>
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright');

const URL_ = process.argv[2] || 'http://localhost:8765/index.html';
const SHOTS = process.argv[3] || '/home/claude/shots';
fs.mkdirSync(SHOTS, { recursive: true });
const FIX = fs.mkdtempSync('/home/claude/fixtures-');

const LISTE = ['Matricule,Employé,Date d\'entrée,Ancienneté', '34,Salma Ait Nassir,19/12/2026,#NUM!', '1,Abdelhamid BOUNNA,09/12/2013,12', '8,Ikram SKIRI,20/04/2015,11',
  '24,Zakariaa AMAD,05/02/2024,2', '31,Badr SINNI,07/04/2026,0'].join('\n');
const HDR = ['', '', '', 'Nbre', 'Reliquat 2018', '2019', 'Reliquat 2019', '2020', 'Reliquat 2020', '2021', 'Reliquat 2021', '2022', 'Reliquat 2022', '2023', 'Reliquat 2023'].join(',');
const RELIQ = '\n\n\n' + HDR + '\n' + [
  ['', 'HAMID BOUNNA', '09/12/2013', '"19,5"', '26', '26', '"19,5"', '16', '"21,5"', '9', '32', '19', '"32,5"', '18', '34'].join(','),
  ['', 'IKRAME SKIRI', '20/04/2015', '18', '5', '5', '5', '5', '5', '0', '12', '10', '"12,5"', '5', '27'].join(',')].join('\n');
function cal(year, rows) {
  const days = [];
  for (let t = Date.UTC(year, 0, 1); t <= Date.UTC(year, 11, 31); t += 86400000) { const d = new Date(t); days.push(String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + year); }
  const L = [['NOM', 'DATE EMBAUCHE', ...days.map(() => '')].join(','), ['x', '', ...days.map(() => '')].join(','), ['', '', ...days].join(',')];
  for (const [n, h, marks] of rows) L.push([n, h, ...days.map(d => marks[d] || '')].join(','));
  return L.join('\n');
}
const mk = (y, m, d, k) => { const o = {}; for (let i = 0; i < k; i++) o[String(d + i).padStart(2, '0') + '/' + String(m).padStart(2, '0') + '/' + y] = 'C'; return o; };
fs.writeFileSync(path.join(FIX, 'liste.csv'), LISTE);
fs.writeFileSync(path.join(FIX, 'reliq.csv'), RELIQ);
fs.writeFileSync(path.join(FIX, 'cal2025.csv'), cal(2025, [['HAMID BOUNNA', '09/12/2013', Object.assign(mk(2025, 3, 3, 5), { '01/01/2025': 'F' })], ['IKRAME SKIRI', '20/04/2015', mk(2025, 7, 7, 5)]]));
fs.writeFileSync(path.join(FIX, 'cal2026.csv'), cal(2026, [['HAMID BOUNNA', '09/12/2013', Object.assign(mk(2026, 3, 2, 3), mk(2026, 12, 14, 3))], ['IKRAME SKIRI', '20/04/2015', mk(2026, 12, 7, 2)], ['Badr Sinni', '', mk(2026, 6, 1, 2)]]));

let n = 0;
const ok = m => { n++; console.log('ok  -', m); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    if (/fonts\.(googleapis|gstatic)\.com/.test(m.location().url || '')) return; // police facultative, sandbox hors ligne
    errors.push('console: ' + m.text());
  });
  page.on('dialog', d => d.accept(d.type() === 'prompt' ? 'Motif de test' : undefined));

  await page.goto(URL_);
  await page.waitForSelector('#main .card, #main .tile');
  assert.ok((await page.textContent('#main')).includes('Pour démarrer'));
  await page.screenshot({ path: path.join(SHOTS, '01-accueil-vide.png') });
  ok('accueil vide : invitation à importer');

  // --- Import via l'écran
  await page.click('#nav a[href="#/import"]');
  await page.setInputFiles('input[type=file]', ['liste.csv', 'reliq.csv', 'cal2025.csv', 'cal2026.csv'].map(f => path.join(FIX, f)));
  await page.click('text=Lire les fichiers');
  await page.waitForSelector('text=✓ Liste du personnel');
  assert.ok((await page.textContent('#main')).includes('Calendriers : 2025, 2026'));
  await page.click('button:has-text("Analyser")');
  await page.waitForSelector('text=Absences à ajouter');
  await page.screenshot({ path: path.join(SHOTS, '02-import-analyse.png'), fullPage: true });
  await page.click('text=Appliquer l\'import');
  await page.waitForURL('**#/employees');
  ok('import : analyse puis application depuis des CSV');

  // --- Liste triée par matricule, Badr démarre en 2026
  const rows = await page.$$eval('#main tbody tr', trs => trs.map(t => t.innerText.replace(/\s+/g, ' ').trim()));
  assert.deepStrictEqual(rows.map(r => r.split(' ')[0]), ['1', '8', '24', '31', '34']);
  const badr = rows.find(r => r.startsWith('31'));
  assert.ok(/—\s*—\s*—/.test(badr) || (badr.match(/—/g) || []).length >= 3, badr);
  assert.ok(rows.find(r => r.startsWith('34')).includes('pas encore entré'));
  await page.screenshot({ path: path.join(SHOTS, '03-salaries.png') });
  ok('liste triée par matricule ; Badr sans 2023-2025 ; Salma « pas encore entré »');

  // --- Fiche + ajout d'une absence manuelle avec chevauchement et demi-journée
  await page.click('tr:has-text("Abdelhamid")');
  await page.waitForSelector('h1:has-text("Abdelhamid")');
  const soldeAvant = await page.textContent('.grid .kpi:first-child b');
  await page.click('button:has-text("+ Mouvement")');
  await page.fill('input[type=date] >> nth=0', '2026-06-08');
  await page.fill('input[type=date] >> nth=1', '2026-06-10');
  await page.check('label:has-text("premier jour") input');
  assert.ok((await page.textContent('.card:has(h2:has-text("Ajouter un mouvement"))')).includes('2,5 jour(s)'));
  await page.click('button:has-text("Enregistrer")');
  await page.waitForSelector('.toast');
  const soldeApres = await page.textContent('.grid .kpi:first-child b');
  assert.notStrictEqual(soldeAvant, soldeApres);
  ok('absence manuelle avec demi-journée : 2,5 j décomptés, solde mis à jour (' + soldeAvant + ' → ' + soldeApres + ')');

  // --- Ajustement : le motif est facultatif
  await page.fill('input[placeholder="ex. +2 ou -1,5"]', '2');
  await page.click('button:has-text("Ajouter un ajustement")');
  await page.waitForSelector('td:has-text("Ajustement")');
  await page.fill('input[placeholder="ex. +2 ou -1,5"]', '1');
  await page.fill('.card:has(h2:has-text("Corrections du solde")) >> input[placeholder="Motif (facultatif)"] >> nth=1', 'Régularisation 2025');
  await page.click('button:has-text("Ajouter un ajustement")');
  await page.waitForSelector('td:has-text("Régularisation 2025")');
  await page.screenshot({ path: path.join(SHOTS, '04-fiche.png'), fullPage: true });
  ok('ajustement : accepté sans motif puis avec motif, visible au grand livre');

  // --- Modifier une absence importée la verrouille ; ré-import la signale
  await page.click('tr:has-text("import") >> button:has-text("Modifier") >> nth=0');
  await page.fill('input[placeholder="Motif de la modification (facultatif)"]', 'Erreur de saisie dans la feuille');
  await page.click('.card:has(h2:has-text("Modifier le mouvement")) >> button:has-text("Enregistrer")');
  await page.waitForSelector('.chip.lock:has-text("corrigé")');
  ok('absence importée modifiée : marquée « corrigé »');

  // --- Règles : simulation puis application
  await page.click('#nav a[href="#/rules"]');
  await page.selectOption('select >> nth=0', 'january');
  await page.click('button:has-text("Simuler l\'impact")');
  await page.waitForSelector('text=Impact simulé');
  assert.strictEqual(await page.inputValue('select >> nth=0'), 'january'); // le choix survit à la simulation
  await page.screenshot({ path: path.join(SHOTS, '05-regles-simulation.png'), fullPage: true });
  await page.fill('input[placeholder="Motif du changement (facultatif)"]', 'Test de changement de méthode');
  await page.click('button:has-text("Simuler l\'impact")');
  await page.click('button:has-text("Appliquer ces règles")');
  await page.waitForSelector('td:has-text("Test de changement de méthode")');
  assert.ok((await page.textContent('#main')).includes('ancienneté : Au 1er janvier'), 'la méthode appliquée n\'est pas celle simulée');
  ok('règles : simulation, application avec motif facultatif et historique');

  // --- Journal
  await page.click('#nav a[href="#/journal"]');
  await page.waitForSelector('h1:has-text("Journal d")');
  const journal = await page.textContent('#main');
  for (const s of ['Règles modifiées', 'Régularisation 2025', 'Import :']) assert.ok(journal.includes(s), 'journal sans « ' + s + ' » :: ' + journal.replace(/\s+/g, ' ').slice(0, 900));
  await page.fill('#jfilter', 'Règles');
  assert.ok((await page.$$('#main tbody tr')).length >= 1);
  await page.screenshot({ path: path.join(SHOTS, '06-journal.png') });
  ok('journal : import, ajustement et changement de règle tracés ; filtre');

  // --- Calendrier
  await page.click('#nav a[href="#/calendar"]');
  await page.waitForSelector('.cal td.name');
  assert.strictEqual(await page.getAttribute('.seg button:has-text("Mois")', 'aria-pressed'), 'true');
  await page.screenshot({ path: path.join(SHOTS, '07a-calendrier-mois.png'), fullPage: true });
  await page.click('.seg button:has-text("Année")');
  await page.waitForSelector('.cal.year th.mth');
  assert.strictEqual((await page.$$('.cal.year th.mth')).length, 12);
  assert.ok((await page.$$('.cal.year td.t-CP')).length >= 1, 'aucun congé affiché en vue année');
  await page.click('button[aria-label="Précédent"]'); // 2025 : fériés et total de Hamid
  await page.waitForSelector('.cal.year td.hol');
  assert.ok((await page.getAttribute('.cal.year td.hol >> nth=0', 'title')) !== null);
  const hamid = await page.$eval('.cal.year tr:has-text("Abdelhamid") td.tot', e => e.textContent.trim());
  assert.strictEqual(hamid, '5', 'total CP 2025 de Hamid');
  await page.screenshot({ path: path.join(SHOTS, '07b-calendrier-annee.png'), fullPage: true });
  // clic sur un congé existant : ouvre sa modification
  await page.click('.cal.year td.t-CP >> nth=0');
  await page.waitForSelector('h2:has-text("Modifier le mouvement")');
  ok('calendrier : vue mois, vue année (12 mois, fériés, total CP), clic sur un congé = modification');
  // clic sur une case libre : ajout pré-rempli
  await page.click('#nav a[href="#/calendar"]');
  await page.waitForSelector('.cal td.name');
  await page.click('.seg button:has-text("Mois")');
  await page.waitForSelector('.cal.month td.free');
  const dayTitle = await page.getAttribute('.cal.month td.free >> nth=0', 'title');
  await page.click('.cal.month td.free >> nth=0');
  await page.waitForSelector('h2:has-text("Ajouter un mouvement")');
  const pre = await page.inputValue('input[type=date] >> nth=0');
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(pre) && dayTitle.includes(pre.split('-').reverse().join('/')), 'date non pré-remplie : ' + pre + ' / ' + dayTitle);
  ok('calendrier : clic sur une case libre = ajout pré-rempli (' + pre + ')');

  // --- Accueil avec données
  await page.click('#nav a[href="#/home"]');
  await page.waitForSelector('.tile');
  assert.strictEqual((await page.$$('.tile')).length, 4);
  assert.ok(await page.$('.chartbox svg path'), 'courbe absente');
  assert.ok(await page.$('.gaugebox svg'), 'jauge absente');
  assert.ok((await page.textContent('#main')).includes('Aucune sauvegarde'), 'rappel de sauvegarde absent');
  await page.screenshot({ path: path.join(SHOTS, '08-accueil.png'), fullPage: true });
  ok('accueil : tuiles, courbe, jauge et rappel de sauvegarde');

  // --- Recherche d'un salarié depuis l'en-tête
  await page.fill('#search', 'zak');
  await page.waitForSelector('h1:has-text("Résumé congés")');
  assert.strictEqual((await page.$$('#main tbody tr')).length, 1);
  assert.ok((await page.textContent('#main tbody')).includes('Zakariaa'));
  await page.click('button:has-text("Effacer")');
  assert.strictEqual((await page.$$('#main tbody tr')).length, 5);
  ok('recherche : filtre par nom depuis l\'en-tête');

  // --- Thème : essai non enregistré, puis enregistré et conservé après rechargement
  const accent = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toUpperCase());
  assert.strictEqual(await accent(), '#556347');
  await page.click('#nav a[href="#/settings"]');
  await page.waitForSelector('h2:has-text("Apparence")');
  await page.click('.seg button:has-text("Océan")');
  assert.strictEqual(await accent(), '#2F5D73');
  await page.screenshot({ path: path.join(SHOTS, '10-parametres-apparence.png'), fullPage: true });
  await page.click('#nav a[href="#/home"]'); // quitter sans enregistrer : retour au thème enregistré
  await page.waitForSelector('.chartbox'); // (l'aperçu du thème contient aussi une .tile)
  assert.strictEqual(await accent(), '#556347', 'un thème non enregistré ne doit pas rester');
  await page.click('#nav a[href="#/settings"]');
  await page.click('.seg button:has-text("Océan")');
  await page.evaluate(() => { const i = document.querySelector('input[aria-label="Couleur principale"]'); i.value = '#0f766e'; i.dispatchEvent(new Event('input', { bubbles: true })); });
  assert.strictEqual(await accent(), '#0F766E');
  assert.ok((await page.textContent('#main')).includes('modifications non enregistrées'));
  await page.click('button:has-text("Enregistrer le thème")');
  await page.waitForSelector('.toast:has-text("Thème enregistré")');
  ok('thème : essai sans effet hors Paramètres ; couleur personnalisée enregistrée');

  // --- Sauvegarde : l'export fait disparaître le rappel
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Exporter le journal")')]);
  assert.ok(/^conges-journal-.*\.json$/.test(dl.suggestedFilename()));
  await page.click('#nav a[href="#/home"]');
  await page.waitForSelector('.chartbox');
  assert.ok(!(await page.textContent('#main')).includes('Aucune sauvegarde'));
  ok('sauvegarde : export du journal, rappel levé');

  // --- Salariés : fiche complète, contrat actif / sorti
  await page.click('#nav a[href="#/staff"]');
  await page.waitForSelector('h1:has-text("Salariés")');
  const nBefore = (await page.$$('#main tbody tr')).length;
  await page.click('button:has-text("Nouvelle fiche")');
  const fld = lab => page.locator('div:has(> label:text-is("' + lab + '")) > :is(input, select)').first();
  await fld('Matricule').fill('99');
  await fld('Nom complet').fill('Test FICHE');
  await fld('Date d\'entrée').fill('2026-01-05');
  await fld('CIN').fill('AB123456');
  await fld('N° CNSS').fill('987654321');
  await fld('Contrat').selectOption('CDI Validé');
  await fld('Société').selectOption('HRC Consulting');
  await fld('Statut').selectOption('En Formation');
  await page.locator('div:has(> label:text-is("Nom")) > input').first().fill('Contact URGENT');
  await page.locator('div:has(> label:text-is("Téléphone")) > input').last().fill('0611223344');
  await fld('Situation familiale').selectOption('Marié(e)');
  await fld('Enfants à charge').fill('2');
  await page.click('button:has-text("Enregistrer")');
  await page.waitForSelector('h1:has-text("Test FICHE")');
  const fiche = await page.textContent('#main');
  assert.ok(fiche.includes('AB123456') && fiche.includes('987654321') && fiche.includes('Marié(e)') && fiche.includes('CDI Validé'));
  assert.ok(fiche.includes('HRC Consulting') && fiche.includes('En Formation') && fiche.includes('Contact URGENT') && fiche.includes('0611223344'), 'société / statut / urgence absents');
  assert.ok(fiche.includes('actif'));
  await page.click('a:has-text("← Salariés")');
  await page.waitForSelector('h2:has-text("Types de contrat")');
  assert.strictEqual((await page.$$('#main tbody tr')).length, nBefore + 1);
  await page.locator('.list-row:has-text("CDI Validé") label.switch').click(); // ce contrat devient « sorti »
  await page.waitForFunction(n => document.querySelectorAll('#main tbody tr').length === n, nBefore);
  await page.click('.seg button:has-text("Anciens")');
  assert.ok((await page.textContent('#main tbody')).includes('Test FICHE'));
  ok('salariés : fiche complète (CIN, CNSS, famille, enfants), type de contrat décoché → ancien salarié');

  // --- Calendrier : filtre actifs / non actifs
  await page.click('#nav a[href="#/calendar"]');
  await page.waitForSelector('.cal td.name');
  await page.click('.seg button:has-text("Mois")');
  await page.click('button:has-text("Aujourd\'hui")');
  await page.waitForSelector('.cal.month td.name');
  assert.ok(!(await page.textContent('.cal')).includes('Test FICHE'), 'un non actif ne doit pas apparaître par défaut');
  await page.click('.seg button:has-text("Non actifs")');
  await page.waitForSelector('.cal td.name:has-text("Test FICHE")');
  await page.click('.seg button:has-text("Tous")');
  assert.ok((await page.textContent('.cal')).includes('Test FICHE') && (await page.textContent('.cal')).includes('Abdelhamid'));
  await page.click('.seg button:has-text("Actifs")');
  ok('calendrier : filtre Actifs / Non actifs / Tous');

  // --- Navette de paie : génération d'après les congés
  await page.click('#nav a[href="#/payroll"]');
  await page.waitForSelector('h1:has-text("Navette de paie")');
  await page.selectOption('select >> nth=0', '__none');
  await page.fill('input[type=month]', '2025-03');
  await page.waitForSelector('#main tbody tr:has-text("BOUNNA")');
  const heads2 = await page.$$eval('#main thead th', e => e.map(x => x.textContent.trim()));
  assert.ok(['Date Embauche', 'Matricule', 'Jours travaillés', 'Congés payés', 'Absence', 'Congés cumulés', 'Obs'].every(c => heads2.includes(c)), heads2.join('|'));
  const iCp = heads2.indexOf('Congés payés');
  const cpCell = await page.$eval('#main tbody tr:has-text("BOUNNA") >> nth=0', (tr, i) => tr.children[i].textContent.trim(), iCp);
  assert.strictEqual(cpCell, '5', 'congés payés de mars 2025 de Hamid');
  const iAdv = heads2.indexOf('Avance à retrancher');
  await page.locator('#main tbody tr:has-text("BOUNNA") td').nth(iAdv).locator('input').fill('300');
  await page.locator('#main tbody tr:has-text("BOUNNA") td').nth(iAdv).locator('input').press('Tab');
  await page.waitForFunction(i => document.querySelector('#main tbody tr td:nth-child(' + (i + 1) + ') input').value === '300', iAdv);
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Télécharger (CSV Excel)")')]);
  assert.strictEqual(dl2.suggestedFilename(), 'navette-sans-societe-2025-03.csv');
  ok('navette de paie : lignes par salarié, congés payés du mois, saisie conservée, export CSV');

  // --- Mouvements : filtres et export
  await page.click('#nav a[href="#/movements"]');
  await page.waitForSelector('h1:has-text("Mouvements")');
  await page.fill('.card:has(label:text-is("Du")) >> div:has(> label:text-is("Du")) > input', '2025-01-01');
  await page.waitForSelector('#main tbody tr');
  const nCp = (await page.$$('#main tbody tr')).length;
  assert.ok(nCp > 0, 'aucun congé listé');
  assert.ok(!(await page.textContent('#main tbody')).includes('Acquisition'));
  await page.locator('label.switch:has-text("Acquisitions")').click();
  await page.waitForFunction(() => document.querySelector('#main tbody').textContent.includes('Acquisition'));
  await page.locator('label.switch:has-text("Congés pris")').click(); // décoche les congés : plus de ligne « Congé annuel »
  await page.waitForFunction(() => !document.querySelector('#main tbody').textContent.includes('Congé annuel'));
  await page.screenshot({ path: path.join(SHOTS, '15-mouvements.png'), fullPage: true });
  const [dl3] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Télécharger (CSV Excel)")')]);
  assert.ok(/^mouvements-.*\.csv$/.test(dl3.suggestedFilename()));
  assert.ok((await page.textContent('#main')).includes('Contrôle avec la feuille de calcul brut'));
  ok('mouvements : filtres congés / absences / acquisitions, export CSV, carte de contrôle');

  // --- Suppression d'une fiche (doublon)
  await page.click('#nav a[href="#/staff"]');
  await page.click('.seg button:has-text("Anciens")');
  await page.click('#main tbody tr:has-text("Test FICHE")');
  await page.waitForSelector('h1:has-text("Test FICHE")');
  await page.click('button:has-text("Supprimer")');
  await page.waitForSelector('h1:has-text("Salariés")');
  await page.click('.seg button:has-text("Tous")');
  assert.ok(!(await page.textContent('#main tbody')).includes('Test FICHE'));
  ok('fiche supprimée (doublon) : disparaît de la liste');

  // --- Résumé congés : historique d'avant 2023 (feuille de calcul brut)
  await page.click('#nav a[href="#/employees"]');
  await page.waitForSelector('h1:has-text("Résumé congés")');
  const heads = await page.$$eval('#main thead th', e => e.map(x => x.textContent.trim()));
  assert.ok(heads.includes('2019') && heads.includes('2022') && heads.includes('2023'), 'colonnes historiques absentes : ' + heads);
  const rowH = await page.$eval('#main tbody tr:has-text("BOUNNA")', e => e.textContent);
  assert.ok(/19,5\s*\/|\/\s*19,5/.test(rowH), 'reliquat 2019 de Hamid absent : ' + rowH);
  ok('résumé congés : colonnes 2019-2022 (jours pris / reliquat) affichées');

  // --- Jours fériés : France programmé, tableau religieux collé, jaune dans le calendrier
  await page.click('#nav a[href="#/rules"]');
  await page.waitForSelector('h2:has-text("Jours fériés")');
  const hol = await page.textContent('#main');
  assert.ok(hol.includes('Noël') && hol.includes('Lundi de Pâques'), 'fériés français non programmés');
  await page.fill('textarea', 'Date\tFête\n20/03/2026\tAïd al-Fitr\n27 mai 2026 ; Aïd al-Adha');
  await page.click('button:has-text("Importer le tableau collé")');
  await page.waitForSelector('.toast:has-text("ajouté")');
  assert.ok((await page.textContent('#main')).includes('Aïd al-Adha'));
  await page.click('#nav a[href="#/calendar"]');
  await page.waitForSelector('.cal td.name');
  await page.click('.seg button:has-text("Année")');
  await page.waitForSelector('.cal.year td.hol');
  const bg = await page.$eval('.cal.year td.hol', e => getComputedStyle(e).backgroundColor);
  assert.strictEqual(bg, 'rgb(247, 216, 74)', 'férié en jaune');
  const green = await page.$eval('.cal.year td.t-CP', e => getComputedStyle(e).backgroundColor);
  assert.strictEqual(green, 'rgb(58, 154, 95)', 'congé en vert');
  ok('fériés : France programmé, tableau collé importé ; calendrier : férié jaune, congé vert');

  // --- Persistance locale : recharger la page conserve les données (IndexedDB)
  await page.reload();
  await page.waitForSelector('#main .card, #main .tile');
  await page.click('#nav a[href="#/employees"]');
  await page.waitForSelector('h1:has-text("Résumé congés")');
  await page.waitForSelector('#main tbody tr');
  assert.strictEqual((await page.$$('#main tbody tr')).length, 5);
  assert.strictEqual(await accent(), '#0F766E', 'le thème enregistré doit survivre au rechargement');
  ok('persistance locale : 5 salariés et thème personnalisé après rechargement');

  // --- Mobile
  await page.setViewportSize({ width: 390, height: 800 });
  await page.click('#dock a[href="#/home"]');
  await page.waitForSelector('.tile');
  assert.ok(await page.isVisible('#dock') && !(await page.isVisible('#side')), 'dock mobile attendu');
  await page.screenshot({ path: path.join(SHOTS, '09-mobile.png') });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  console.log('    (défilement horizontal en mobile :', overflow, ')');

  // --- Caisse : saisie d'un mouvement, solde, contrôle, volets du tableau de bord
  await page.evaluate(() => { location.hash = '#/cash'; });
  await page.waitForSelector('h1:has-text("Caisse")');
  await page.click('button:has-text("+ Mouvement de caisse")');
  await page.waitForSelector('h2:has-text("Nouveau mouvement de caisse")');
  const cf = '.card:has(h2:has-text("Nouveau mouvement de caisse"))';
  await page.selectOption(cf + ' select >> nth=0', 'Dépôt');
  await page.fill(cf + ' input[type=number] >> nth=0', '1500');
  await page.selectOption(cf + ' select >> nth=3', '__custom');
  await page.fill(cf + ' input[placeholder="Détail (saisie libre)"]', 'Alimentation test');
  await page.click(cf + ' >> button:has-text("Enregistrer")');
  await page.waitForSelector('td:has-text("Alimentation test")');
  await page.click('button:has-text("+ Mouvement de caisse")');
  await page.selectOption(cf + ' select >> nth=0', 'Achat');
  await page.fill(cf + ' input[type=number] >> nth=0', '200,5'.replace(',', '.'));
  await page.selectOption(cf + ' select >> nth=2', 'Librairie');
  await page.click(cf + ' >> button:has-text("Enregistrer")');
  await page.waitForSelector('td:has-text("Librairie")');
  const cashTxt = await page.textContent('#main');
  assert.ok(/1\s?299,50/.test(cashTxt.replace(/[  ]/g, ' ')), 'solde de caisse attendu 1 299,50 : ' + cashTxt.slice(0, 300));
  await page.fill('.card:has(h2:has-text("Contrôle de caisse")) input[placeholder="Espèces comptées (dh)"]', '1299.5');
  await page.click('button:has-text("Enregistrer le contrôle")');
  await page.waitForSelector('.card:has(h2:has-text("Contrôle de caisse")) table');
  await page.evaluate(() => { location.hash = '#/home'; });
  await page.waitForSelector('.card:has(h2:has-text("Caisse")) .list-row');
  const home = (await page.textContent('#main')).replace(/[  ]/g, ' ');
  assert.ok(home.includes('Absences') && /1\s?299,50/.test(home) && home.includes('Librairie'), 'volets accueil');
  ok('caisse : saisie, solde cumulé, contrôle ; volets Absences et Caisse sur l\'accueil');

  assert.deepStrictEqual(errors, [], 'erreurs console : ' + errors.join(' | '));
  ok('aucune erreur console / JavaScript');
  await browser.close();
  console.log('\n' + n + ' vérifications passées');
})().catch(e => { console.error('ECHEC', e); process.exit(1); });
