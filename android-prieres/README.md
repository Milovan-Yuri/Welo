# Prières Maroc

Application Android (Kotlin, Jetpack Compose, Material 3) qui calcule et affiche
les heures de prière selon les règles du ministère marocain des Habous, avec un widget d'écran d'accueil.
Pas de rappel ni d'alarme.

## Règles de calcul
| Élément | Règle |
|---|---|
| Fajr | soleil à 19° sous l'horizon |
| Chourouk | lever du soleil (réfraction 0,833°) |
| Dhuhr | passage au méridien + 5 min |
| Asr | ombre = objet + ombre de midi (malékite) |
| Maghrib | coucher du soleil + 5 min |
| Icha | soleil à 17° sous l'horizon |

Heure légale : GMT+1 jusqu'au 19/09/2026 (GMT pendant Ramadan), puis **GMT définitif** depuis le
20/09/2026 (décret n° 2.26.530). Ce passage est codé en dur (`MoroccoTime.kt`) pour rester juste même
si la base des fuseaux du téléphone n'est pas à jour.

Les réglages permettent d'ajuster chaque prière de ±15 min (pour coller à sa mosquée) et la date
hégirienne de ±2 jours.

## Fonctions
- 45 villes marocaines ou position GPS (sans Google Play Services).
- Carte « Prochaine prière » avec compte à rebours et barre de progression ondulée.
- Navigation jour par jour, date grégorienne et hégirienne.
- Couleurs dynamiques Material You (Android 12+), thème vert sinon, mode sombre, edge-to-edge.
- Widget redimensionnable (Glance) : compact (prochaine prière), large (6 horaires en ligne)
  ou haut (liste). Se rafraîchit à chaque prière et à minuit.

## Compiler
```
cd android-prieres
./gradlew assembleRelease     # app/build/outputs/apk/release/app-release.apk
./gradlew testDebugUnitTest   # tests du calcul
```
Prérequis : JDK 17+, SDK Android avec la plateforme 36 (Android 16). L'APK release est signé avec la clé
de debug pour une installation directe ; utilisez votre propre clé pour une publication sur le Play Store.
Le workflow GitHub `APK Prières Maroc` compile aussi l'APK et le publie en artefact.

## En cas de plantage
L'application enregistre toute erreur et l'affiche au lancement suivant, avec des boutons
« Copier » et « Partager » pour transmettre le rapport.
