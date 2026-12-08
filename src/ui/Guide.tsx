import { useState } from 'react';
import { BRAND } from '../core/brand';
import { LogoMark } from './Logo';

interface Chapter {
  id: string;
  title: string;
  intro: string;
  steps: string[];
  tip?: string;
}

export const CHAPTERS: Chapter[] = [
  {
    id: 'start',
    title: 'Premiers pas',
    intro: "AfriMotion anime vos propres dessins : on découpe le dessin en pièces, on pose un squelette, puis on anime image par image. Rien n'est envoyé sur Internet.",
    steps: [
      'En haut : les fichiers (Nouveau, Ouvrir, Enregistrer), l’import, puis les outils.',
      'Au centre : la scène. Molette = zoom, Alt + glisser = déplacer la vue, ⤢ = tout voir.',
      'À droite : les réglages de ce qui est sélectionné (calque, os, effets, caméra…).',
      'En bas : la timeline. Espace = lecture, ← → = image par image.',
      'Cliquez « ▶ Démo » pour ouvrir la scène du Roi (planches dessinées à la main, animées dans AfriMotion), puis appuyez sur Lecture.',
    ],
    tip: 'Ctrl+Z annule tout, même une découpe. Le projet est sauvegardé automatiquement sur cet ordinateur.',
  },
  {
    id: 'storyboard',
    title: 'Animer un storyboard',
    intro: 'Une planche de storyboard devient une animatique : chaque case devient un plan qui dure le temps choisi.',
    steps: [
      'Cliquez sur « 🎬 Storyboard » en haut (ou sur l’accueil) et choisissez l’image de la planche (PNG ou JPG).',
      'Les cases sont trouvées automatiquement et mises à la suite (2 s chacune). Appuyez sur Lecture.',
      'Pour changer la durée d’un plan : cliquez le plan dans « Calques » (à droite), puis réglez « Visible de l’image / à l’image ».',
      'Pour colorier un plan : outil « 🎨 Peinture » (touche P), choisissez une couleur à droite, cliquez dans les zones fermées par le trait.',
      'Pour faire bouger un élément du plan : suivez « Découper » puis « Animer ».',
      'Exportez en MP4 (bouton en haut à droite).',
    ],
    tip: 'Si la couleur déborde, augmentez « Fermer les trous ». Si une case n’est pas trouvée, importez-la seule avec « Importer ».',
  },
  {
    id: 'cut',
    title: 'Découper un dessin',
    intro: 'Chaque partie qui bouge (tête, bras, canne, pagne…) doit être un calque séparé.',
    steps: [
      'Importez le dessin avec « Importer ». Planche scannée sur papier : « Supprimer le fond » dans les réglages du calque.',
      'Plusieurs dessins sur une même planche : « Séparer les pièces » les range chacun dans un calque.',
      '« ✂ Lasso » (L) : cliquez autour de la partie, Entrée pour couper.',
      '« 🪄 Baguette » (W) : cliquez une zone de couleur ; Maj+clic ajoute, Ctrl+clic retire, Entrée coupe.',
      '« ✨ Découpe IA » (S) : chargez d’abord le modèle (panneau « Découpage automatique »), puis cliquez sur la forme ; l’IA propose le contour, Entrée coupe.',
    ],
    tip: 'L’image d’origine n’est jamais abîmée : Ctrl+Z revient en arrière.',
  },
  {
    id: 'rig',
    title: 'Poser un squelette',
    intro: 'Les os font bouger les pièces. Un os a un pivot (le rond) et une pointe.',
    steps: [
      'Outil « 🦴 Os » (B) : glissez du pivot vers la pointe (ex. de l’épaule au coude).',
      'Pour un os enfant : sélectionnez l’os parent puis partez de sa pointe.',
      'Sélectionnez un calque et choisissez son os dans « Lié à l’os ».',
      '« Déformation : maillage » plie le dessin avec l’os au lieu de le tourner d’un bloc (bras, pagne, corps).',
      'Os « ressort » : cheveux, foulards, pagnes suivent tout seuls avec un retard.',
    ],
  },
  {
    id: 'animate',
    title: 'Animer',
    intro: 'On place des poses clés ; AfriMotion fait les images entre les deux.',
    steps: [
      'Allez à une image de la timeline, outil « ↖ Sélection » (V), tournez un os : une clé est posée.',
      'Maj + glisser déplace l’os ; Ctrl + glisser l’étire (squash & stretch).',
      'Choisissez la courbe : anticipation, dépassement, rebond, élastique… (menu « Interpolation »).',
      'Mouvements prêts dans les réglages de l’os : saut, surprise, salut, respiration, clignement.',
      'Visage : enregistrez des expressions (panneau « Expressions et poses »), ou des dessins de remplacement (bouches, yeux, têtes).',
      'Dialogue : importez un son, puis « Synchro labiale » pose les bouches toutes seules.',
    ],
    tip: 'La pelure d’oignon (en bas) montre les images voisines pour vérifier le mouvement.',
  },
  {
    id: 'look',
    title: 'Couleur, lumière et caméra',
    intro: 'Pour que le personnage appartienne au décor et que la scène vive.',
    steps: [
      '« Lumière et ombre » (réglages du calque) : teinte du décor, liseré de lumière, ombre portée au sol.',
      '« Profondeur » du calque : 0,6 pour un décor lointain, 1 pour les personnages, 1,3 pour un premier plan.',
      'Panneau « Caméra » : centre, zoom, rotation ; chaque changement pose une clé. Cochez « Vue caméra » pour voir le cadre final.',
      'Panneau « Effets » : pluie, poussière, explosion, eau, vent (le vent fait flotter les os ressort).',
    ],
  },
  {
    id: 'export',
    title: 'Enregistrer et exporter',
    intro: 'Deux choses différentes : le projet (pour continuer plus tard) et la vidéo (pour montrer).',
    steps: [
      '« Enregistrer » (Ctrl+S) crée un fichier .afrimotion.json avec tous les dessins.',
      '« Export MP4 » crée la vidéo avec le son, le flou de mouvement et la caméra.',
      '« Export PNG » crée une suite d’images (fond transparent possible) pour un autre logiciel de montage.',
    ],
  },
];

export function Guide({ onClose, start = 'start' }: { onClose: () => void; start?: string }) {
  const [cur, setCur] = useState(start);
  const ch = CHAPTERS.find((c) => c.id === cur) ?? CHAPTERS[0];
  return (
    <div className="modal-back" onClick={onClose} data-testid="guide">
      <div className="modal guide" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Guide">
        <aside>
          <div className="guide-brand">
            <LogoMark size={40} />
            <div>
              <strong>Guide {BRAND.name}</strong>
              <small>Conçu par {BRAND.creator}</small>
            </div>
          </div>
          {CHAPTERS.map((c, i) => (
            <button key={c.id} className={c.id === cur ? 'active' : ''} onClick={() => setCur(c.id)}>
              {i + 1}. {c.title}
            </button>
          ))}
        </aside>
        <section>
          <h2>{ch.title}</h2>
          <p>{ch.intro}</p>
          <ol>
            {ch.steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
          {ch.tip && <p className="tip">💡 {ch.tip}</p>}
          <div className="row buttons">
            <button onClick={onClose}>Fermer</button>
            {CHAPTERS.indexOf(ch) < CHAPTERS.length - 1 && (
              <button className="primary" onClick={() => setCur(CHAPTERS[CHAPTERS.indexOf(ch) + 1].id)}>
                Suivant →
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
