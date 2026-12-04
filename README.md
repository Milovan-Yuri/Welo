# Portail Congés

Application web (aucune installation de serveur) : base locale dans le navigateur, journal chiffré
synchronisé via Google Drive, import de vos feuilles Google Sheets, règles marocaines datées.

## Lancer en local
Aucun Python ni serveur : double-cliquez sur `index.html`. Tout fonctionne hors ligne (import CSV, saisie,
calendrier mois/année, règles, journal, thème). Les données sont gardées dans le navigateur utilisé :
**exportez une sauvegarde régulièrement** (Paramètres → Exporter le journal ; l'accueil vous le rappelle).
Les feuilles Google ne servent qu'à l'import initial ; le suivi se fait ensuite dans le portail.
Google Drive (facultatif, sauvegarde / autre appareil) exige une adresse https:// ou http://localhost.

## Publier (accès depuis n'importe où)
Déposez le dossier tel quel sur un hébergement statique en HTTPS : GitHub Pages, Netlify, Cloudflare Pages…
Aucun build. Les données ne sont PAS sur cet hébergement : il ne sert que le code.

## Connecter Google Drive (une fois)
1. console.cloud.google.com → créer un projet.
2. « API et services » → Bibliothèque → activer **Google Drive API** et **Google Sheets API**.
3. « Écran de consentement OAuth » → Externe → mode Test → ajouter votre adresse Google comme utilisateur test.
4. « Identifiants » → Créer → **ID client OAuth**, type Application Web →
   « Origines JavaScript autorisées » : l'URL de votre site (ex. https://moi.github.io) et http://localhost:8765.
5. Dans le portail : Paramètres → coller l'ID client, choisir une **phrase secrète**, « Se connecter ».
   Première fois : le coffre est créé ; sur les autres appareils : la même phrase est exigée.
Portée demandée : `drive.file` (le portail ne voit que son propre dossier « Conges-RH-Journal ») et
`spreadsheets.readonly` (lecture de vos feuilles pour l'import).
La phrase secrète n'est stockée nulle part : perdue, le journal sur Drive est irrécupérable
(pensez à « Exporter le journal » de temps en temps).

## Principe
- **Journal en ajout seul** = source de vérité. Salariés, soldes, grand livre en sont déduits.
  Une correction ajoute une ligne ; rien n'est effacé ni écrasé ; chaque modification demande un motif.
- **Import** : analyse d'abord, validation ensuite. Vos corrections manuelles (fiche, reliquat, absence modifiée,
  absence annulée) ne sont jamais écrasées par un import : elles sont signalées en « désaccords ».
- **Règles datées** : changement = date d'effet + motif + simulation d'impact par salarié avant application.
  Les autres appareils reçoivent une notification à la synchronisation.
- **Ancienneté** : prorata à la date anniversaire (nouveau taux dès le mois de l'anniversaire) ; 1er janvier ou
  31 décembre restent sélectionnables.
- Congés décomptés du lundi au vendredi hors fériés ; seul le congé annuel est déduit du solde.

## Tests
    node test/core.test.js && node test/sync.test.js && node test/importer.test.js
    node test/ui.test.js http://localhost:8765/index.html ./captures     # nécessite Playwright

## Avertissements
Le barème (18 j/an, +1,5 j par 5 ans, plafond 30 j) est celui du Code du travail marocain tel que connu ;
à faire valider par votre conseil juridique avant usage officiel.
