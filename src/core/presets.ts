import type { Interp, TrackProp } from './types';

/**
 * Bibliothèque de mouvements de départ fondés sur les principes classiques de l'animation
 * (anticipation, squash & stretch, dépassement, amorti). Chaque mouvement pose des clés
 * ordinaires, que l'artiste peut ensuite modifier.
 */
export interface PresetKey {
  prop: TrackProp;
  frame: number;
  value: number;
  interp: Interp;
}

export interface PresetContext {
  start: number;
  fps: number;
  /** Dernière image du projet. */
  end: number;
  /** Rotation et position actuelles de l'os à l'image de départ. */
  rotation: number;
  tx: number;
  ty: number;
  /** Longueur de l'os : sert d'échelle pour les sauts. */
  length: number;
}

export interface Preset {
  id: string;
  label: string;
  hint: string;
  build: (c: PresetContext) => PresetKey[];
}

const s = (c: PresetContext, seconds: number) => Math.min(c.end, Math.round(c.start + seconds * c.fps));

export const PRESETS: Preset[] = [
  {
    id: 'blink',
    label: 'Clignement des yeux',
    hint: "Pour l'os d'un œil ou d'une paupière (horizontal) : se ferme brièvement toutes les 2 à 4 s jusqu'à la fin.",
    build: (c) => {
      const keys: PresetKey[] = [];
      let f = c.start + Math.round(c.fps * 0.8);
      let i = 0;
      while (f + 5 <= c.end) {
        keys.push({ prop: 'scaleY', frame: f, value: 1, interp: 'ease-in' });
        keys.push({ prop: 'scaleY', frame: f + 2, value: 0.08, interp: 'constant' });
        keys.push({ prop: 'scaleY', frame: f + 3, value: 0.08, interp: 'ease-out' });
        keys.push({ prop: 'scaleY', frame: f + 5, value: 1, interp: 'ease' });
        // intervalle irrégulier, comme un vrai clignement
        f += Math.round(c.fps * (2 + ((i * 7919) % 13) / 6.5));
        i++;
      }
      return keys;
    },
  },
  {
    id: 'jump',
    label: 'Saut cartoon',
    hint: "Pour l'os racine : s'écrase, s'étire en décollant, s'écrase à l'atterrissage.",
    build: (c) => {
      const h = Math.max(60, c.length * 1.6);
      const t = [0, 0.25, 0.38, 0.7, 1.0, 1.08, 1.3, 1.5].map((x) => s(c, x));
      return [
        // position verticale (le saut)
        { prop: 'ty', frame: t[0], value: c.ty, interp: 'ease' },
        { prop: 'ty', frame: t[1], value: c.ty + h * 0.08, interp: 'ease-out' },
        { prop: 'ty', frame: t[2], value: c.ty - h * 0.3, interp: 'ease-out' },
        { prop: 'ty', frame: t[3], value: c.ty - h, interp: 'ease-in' },
        { prop: 'ty', frame: t[4], value: c.ty, interp: 'linear' },
        { prop: 'ty', frame: t[5], value: c.ty + h * 0.06, interp: 'ease-out' },
        { prop: 'ty', frame: t[6], value: c.ty, interp: 'ease' },
        // squash & stretch le long de l'os
        { prop: 'scaleX', frame: t[0], value: 1, interp: 'ease' },
        { prop: 'scaleX', frame: t[1], value: 0.75, interp: 'ease-out' },
        { prop: 'scaleX', frame: t[2], value: 1.25, interp: 'ease' },
        { prop: 'scaleX', frame: t[3], value: 1, interp: 'ease-in' },
        { prop: 'scaleX', frame: t[4] - 1 >= t[3] ? t[4] - 1 : t[4], value: 1.18, interp: 'linear' },
        { prop: 'scaleX', frame: t[5], value: 0.72, interp: 'overshoot' },
        { prop: 'scaleX', frame: t[7], value: 1, interp: 'ease' },
        { prop: 'scaleY', frame: t[0], value: 1, interp: 'ease' },
        { prop: 'scaleY', frame: t[1], value: 1.2, interp: 'ease-out' },
        { prop: 'scaleY', frame: t[2], value: 0.85, interp: 'ease' },
        { prop: 'scaleY', frame: t[3], value: 1, interp: 'ease-in' },
        { prop: 'scaleY', frame: t[5], value: 1.25, interp: 'overshoot' },
        { prop: 'scaleY', frame: t[7], value: 1, interp: 'ease' },
      ];
    },
  },
  {
    id: 'take',
    label: 'Réaction surprise',
    hint: 'Recul (anticipation), grand mouvement qui dépasse, puis retour amorti.',
    build: (c) => [
      { prop: 'rotation', frame: s(c, 0), value: c.rotation, interp: 'ease' },
      { prop: 'rotation', frame: s(c, 0.3), value: c.rotation + 12, interp: 'anticipation-overshoot' },
      { prop: 'rotation', frame: s(c, 0.55), value: c.rotation - 30, interp: 'elastic' },
      { prop: 'rotation', frame: s(c, 1.4), value: c.rotation, interp: 'ease' },
      { prop: 'scaleX', frame: s(c, 0), value: 1, interp: 'ease' },
      { prop: 'scaleX', frame: s(c, 0.3), value: 0.85, interp: 'ease-out' },
      { prop: 'scaleX', frame: s(c, 0.42), value: 1.2, interp: 'overshoot' },
      { prop: 'scaleX', frame: s(c, 0.9), value: 1, interp: 'ease' },
    ],
  },
  {
    id: 'wave',
    label: 'Salut / balancement',
    hint: "Va-et-vient régulier, pour une main, une queue ou un objet suspendu.",
    build: (c) => {
      const keys: PresetKey[] = [];
      const step = Math.max(2, Math.round(c.fps * 0.25));
      let f = c.start;
      let i = 0;
      while (f <= c.end && i < 9) {
        keys.push({ prop: 'rotation', frame: f, value: c.rotation + (i === 0 ? 0 : i % 2 ? -25 : 15), interp: 'ease' });
        f += step;
        i++;
      }
      if (keys.length) keys.push({ prop: 'rotation', frame: Math.min(c.end, f), value: c.rotation, interp: 'ease' });
      return keys;
    },
  },
  {
    id: 'breath',
    label: 'Respiration',
    hint: "Léger gonflement continu jusqu'à la fin : le personnage reste vivant même immobile.",
    build: (c) => {
      const keys: PresetKey[] = [];
      const half = Math.max(4, Math.round(c.fps * 1.2));
      for (let f = c.start, i = 0; f <= c.end; f += half, i++) {
        keys.push({ prop: 'scaleX', frame: f, value: i % 2 ? 1.03 : 1, interp: 'ease' });
        keys.push({ prop: 'scaleY', frame: f, value: i % 2 ? 1.02 : 1, interp: 'ease' });
      }
      return keys;
    },
  },
  {
    id: 'bounce',
    label: 'Balle qui rebondit',
    hint: "Chute avec rebonds décroissants et écrasement à chaque contact (os racine).",
    build: (c) => {
      const keys: PresetKey[] = [];
      let h = Math.max(80, c.length * 2);
      let f = c.start;
      let dur = Math.max(4, Math.round(c.fps * 0.35));
      keys.push({ prop: 'ty', frame: f, value: c.ty - h, interp: 'ease-in' });
      for (let i = 0; i < 4 && f + dur <= c.end; i++) {
        f += dur;
        keys.push({ prop: 'ty', frame: f, value: c.ty, interp: 'ease-out' });
        keys.push({ prop: 'scaleX', frame: Math.max(c.start, f - 1), value: 1.1, interp: 'linear' });
        keys.push({ prop: 'scaleX', frame: f, value: 1 - 0.25 / (i + 1), interp: 'ease-out' });
        keys.push({ prop: 'scaleX', frame: Math.min(c.end, f + 2), value: 1, interp: 'ease' });
        h *= 0.5;
        dur = Math.max(2, Math.round(dur * 0.72));
        if (f + dur > c.end) break;
        f += dur;
        keys.push({ prop: 'ty', frame: f, value: c.ty - h, interp: 'ease-in' });
      }
      return keys;
    },
  },
];
