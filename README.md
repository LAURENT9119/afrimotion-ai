# AfriMotion AI

Logiciel d'assistance à l'animation 2D : préserver le dessin original, automatiser les tâches répétitives, donner vie aux personnages.

**Statut : prototype de l'éditeur (phase P1 du cahier des charges).** Aucune IA n'est encore branchée : cette base pose le format de projet, le canvas, le rig, la timeline et l'export, sur lesquels viendront la segmentation (SAM 2), l'auto-rig et le reste.

## Lancer le prototype

Prérequis : Node.js 22.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # tests unitaires (interpolation, rig, format, historique)
npm run build      # version de production dans dist/
```

Utilisez Chrome ou Edge pour l'export MP4 (WebCodecs). C'est aussi le moteur de la WebView2 de Windows, donc de la future application Tauri.

## Ce que fait le prototype

| Étape | Fonction |
|---|---|
| Import | PNG, JPEG, WebP, PSD avec calques ; vérification du type, de la taille et du décodage |
| Découpe | Lasso manuel (outil **Découpe**, `L`) : la pièce devient un calque, l'image d'origine est conservée |
| Rig | Outil **Os** (`B`) : os hiérarchiques, pivot et extrémité, calques liés à un os |
| Animation | Glisser un os = rotation avec clé auto ; Maj+glisser = déplacement ou pas de 15° ; interpolation linéaire, accélération/décélération ou constante ; pelure d'oignon |
| Lecture | À la fréquence du projet (12, 24, 25, 30, 60 i/s) |
| Export | MP4 H.264, séquence PNG (ZIP, fond transparent possible) |
| Projet | Fichier `.afrimotion.json` versionné et validé à l'ouverture ; annuler/rétablir ; sauvegarde automatique locale et restauration après fermeture brutale |

### Outils d'animation « cartoon »

L'objectif : garder les mêmes dessins et le même découpage que l'animation cut-out, mais obtenir la souplesse des cartoons classiques.

| Principe | Dans l'éditeur |
|---|---|
| Membres souples | Calque en **maillage souple** : l'image se plie avec l'os, son parent et ses enfants (poids automatiques, rendu WebGL) |
| Squash & stretch | **Étirement** et **Épaisseur** par os, avec conservation du volume ; Ctrl+glisser un os pour l'étirer |
| Timing | Courbes **anticipation**, **dépassement**, **rebond**, **élastique**, départ lent, arrivée douce |
| Mouvement secondaire | Os **ressort** : cheveux, foulards, pagnes, queues suivent avec retard et rebond, sans clé |
| Mouvements prêts | Saut cartoon, réaction surprise, salut, respiration, balle qui rebondit |
| Cut-out | **Import PSD** avec calques à leur place ; **dessins de remplacement** (mains, bouches) choisis image par image |
| Gestes rapides | **Flou de mouvement** à l'export |
| Visage et émotions | **Bibliothèque d'expressions** : enregistrer la pose du visage (sourcils, paupières, bouche de remplacement) et la rappeler à n'importe quelle image, avec la courbe de transition voulue ; **clignement** automatique |
| Dialogue | **Synchro labiale** : importer un WAV/MP3, l'analyse locale de la voix (énergie, timbre) pose les bouches de remplacement image par image (repos, fermée, entrouverte, ouverte, étirée, arrondie), quelle que soit la langue ; son joué pendant la lecture, forme d'onde dans la timeline, son inclus dans l'export MP4 |
| Effets | **Pluie** (éclaboussures au sol), **poussière** d'impact, **explosion** (éclair, boule de feu, fumée, étincelles), **eau** (vagues, écume, reflets), **vent** (traits visibles + force qui fait flotter les os ressort) |

Le bouton **Démo émotions** montre six émotions enchaînées (neutre, joie, surprise, tristesse, colère, peur) sous le vent, avec mer, pluie, explosion et poussière.

Le bouton **Démo saut** charge un personnage déjà découpé et riggé qui saute puis salue, avec maillage, squash & stretch, foulard ressort et flou de mouvement.

Raccourcis : `Espace` lecture, `←`/`→` image par image, `K` poser une clé, `Ctrl+Z` / `Ctrl+Maj+Z`, `Ctrl+S`, `Suppr`.

## Organisation du code

```
src/core/      modèle, interpolation, cinématique (rig), rendu, format de projet, historique
src/export/    export MP4 (WebCodecs + mp4-muxer) et séquence PNG
src/ui/        interface React : barre d'outils, canvas, propriétés, timeline
```

Le cœur (`src/core`) ne dépend pas de React : il pourra être réutilisé par le moteur natif ou les services Python.

## Limites connues

- Les poids du maillage sont automatiques : pas encore de pinceau pour les retoucher.
- Le flou de mouvement n'est pas visible pendant la lecture (seulement à l'export), pour garder une lecture fluide.
- Quand on découpe une pièce dans un dessin plein, la zone dessous reste vide : c'est le rôle du futur module de reconstruction (inpainting).
- Pas encore d'emballage desktop : l'application tourne dans le navigateur. Le passage à Tauri se fera sans changer le code de l'éditeur.
- Interface en français uniquement pour l'instant.

## Suite prévue

1. Emballage Tauri pour Windows.
2. Service Python local (FastAPI) + segmentation SAM 2 pour proposer les masques à corriger.
3. Déformation par maillage aux articulations.
4. Test sur un corpus de dessins d'artistes partenaires.
