import type { Interp, Keyframe } from './types';

/** Courbe d'accélération/décélération (cubique ease-in-out). */
export function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

const C1 = 1.70158;
const C2 = C1 * 1.525;
const C3 = C1 + 1;

export function bounceOut(t: number): number {
  const n = 7.5625;
  const d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
}

/**
 * Courbes de temps. Les courbes « cartoon » sortent volontairement de [0,1] :
 * anticipation = recul avant le mouvement, dépassement = va trop loin puis revient.
 */
export function applyInterp(interp: Interp, t: number): number {
  switch (interp) {
    case 'constant':
      return 0;
    case 'ease':
      return easeInOut(t);
    case 'ease-in':
      return t * t * t;
    case 'ease-out':
      return 1 - Math.pow(1 - t, 3);
    case 'anticipation':
      return C3 * t * t * t - C1 * t * t;
    case 'overshoot':
      return 1 + C3 * Math.pow(t - 1, 3) + C1 * Math.pow(t - 1, 2);
    case 'anticipation-overshoot':
      return t < 0.5
        ? (Math.pow(2 * t, 2) * ((C2 + 1) * 2 * t - C2)) / 2
        : (Math.pow(2 * t - 2, 2) * ((C2 + 1) * (t * 2 - 2) + C2) + 2) / 2;
    case 'bounce':
      return bounceOut(t);
    case 'elastic': {
      if (t === 0 || t === 1) return t;
      const c4 = (2 * Math.PI) / 3;
      return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
    }
    default:
      return t;
  }
}

export const INTERP_LABELS: Record<Interp, string> = {
  ease: 'Accélération / décélération',
  linear: 'Linéaire',
  'ease-in': 'Départ lent',
  'ease-out': 'Arrivée douce',
  anticipation: 'Anticipation (recul puis départ)',
  overshoot: 'Dépassement (va trop loin, revient)',
  'anticipation-overshoot': 'Anticipation + dépassement',
  bounce: 'Rebond',
  elastic: 'Élastique',
  constant: 'Constante (pose tenue)',
};

/** Valeur d'une piste à une image donnée (les clés doivent être triées par frame). */
export function evaluateTrack(keys: Keyframe[], frame: number, fallback = 0): number {
  if (keys.length === 0) return fallback;
  if (frame <= keys[0].frame) return keys[0].value;
  const last = keys[keys.length - 1];
  if (frame >= last.frame) return last.value;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (frame >= a.frame && frame < b.frame) {
      const t = (frame - a.frame) / (b.frame - a.frame);
      return a.value + (b.value - a.value) * applyInterp(a.interp, t);
    }
  }
  return last.value;
}

/** Insère ou remplace la clé à cette image ; renvoie un nouveau tableau trié. */
export function setKey(keys: Keyframe[], frame: number, value: number, interp?: Interp): Keyframe[] {
  const existing = keys.find((k) => k.frame === frame);
  const next = keys.filter((k) => k.frame !== frame);
  next.push({ frame, value, interp: interp ?? existing?.interp ?? 'ease' });
  next.sort((a, b) => a.frame - b.frame);
  return next;
}

export function removeKey(keys: Keyframe[], frame: number): Keyframe[] {
  return keys.filter((k) => k.frame !== frame);
}
