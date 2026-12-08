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
| Import | PNG, JPEG, WebP ; vérification du type, de la taille et du décodage |
| Découpe | Lasso manuel (outil **Découpe**, `L`) : la pièce devient un calque, l'image d'origine est conservée |
| Rig | Outil **Os** (`B`) : os hiérarchiques, pivot et extrémité, calques liés à un os |
| Animation | Glisser un os = rotation avec clé auto ; Maj+glisser = déplacement ou pas de 15° ; interpolation linéaire, accélération/décélération ou constante ; pelure d'oignon |
| Lecture | À la fréquence du projet (12, 24, 25, 30, 60 i/s) |
| Export | MP4 H.264, séquence PNG (ZIP, fond transparent possible) |
| Projet | Fichier `.afrimotion.json` versionné et validé à l'ouverture ; annuler/rétablir ; sauvegarde automatique locale et restauration après fermeture brutale |

Le bouton **Démo** charge un personnage déjà découpé et riggé qui salue de la main.

Raccourcis : `Espace` lecture, `←`/`→` image par image, `K` poser une clé, `Ctrl+Z` / `Ctrl+Maj+Z`, `Ctrl+S`, `Suppr`.

## Organisation du code

```
src/core/      modèle, interpolation, cinématique (rig), rendu, format de projet, historique
src/export/    export MP4 (WebCodecs + mp4-muxer) et séquence PNG
src/ui/        interface React : barre d'outils, canvas, propriétés, timeline
```

Le cœur (`src/core`) ne dépend pas de React : il pourra être réutilisé par le moteur natif ou les services Python.

## Limites connues

- Les calques sont rigides (pas encore de déformation par maillage) : les articulations peuvent montrer des jonctions.
- Quand on découpe une pièce dans un dessin plein, la zone dessous reste vide : c'est le rôle du futur module de reconstruction (inpainting).
- Pas encore d'emballage desktop : l'application tourne dans le navigateur. Le passage à Tauri se fera sans changer le code de l'éditeur.
- Interface en français uniquement pour l'instant.

## Suite prévue

1. Emballage Tauri pour Windows.
2. Service Python local (FastAPI) + segmentation SAM 2 pour proposer les masques à corriger.
3. Déformation par maillage aux articulations.
4. Test sur un corpus de dessins d'artistes partenaires.
