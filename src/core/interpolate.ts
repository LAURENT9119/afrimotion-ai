import type { Interp, Keyframe } from './types';

/** Courbe d'accélération/décélération (cubique ease-in-out). */
export function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function applyInterp(interp: Interp, t: number): number {
  switch (interp) {
    case 'constant':
      return 0;
    case 'ease':
      return easeInOut(t);
    default:
      return t;
  }
}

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
