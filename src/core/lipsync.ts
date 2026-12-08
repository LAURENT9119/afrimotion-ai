/**
 * Synchronisation labiale sans service distant : analyse du signal image par image.
 * Ce n'est pas une reconnaissance de phonèmes (comme Rhubarb) : on mesure l'énergie
 * et le timbre de la voix pour choisir une forme de bouche. C'est indépendant de la
 * langue, donc utilisable en français, en anglais comme en langues africaines,
 * et toujours corrigeable à la main.
 */

export type Viseme = 'rest' | 'closed' | 'small' | 'open' | 'wide' | 'round';

export const VISEMES: Viseme[] = ['rest', 'closed', 'small', 'open', 'wide', 'round'];

export const VISEME_LABELS: Record<Viseme, string> = {
  rest: 'Repos (silence)',
  closed: 'Fermée (m, b, p)',
  small: 'Entrouverte',
  open: 'Ouverte (a)',
  wide: 'Étirée (é, i)',
  round: 'Arrondie (o, ou)',
};

export interface FrameFeatures {
  rms: number;
  /** Taux de passage par zéro : élevé pour les sons aigus et sifflants (é, i, s). */
  zcr: number;
}

export function frameFeatures(samples: Float32Array, sampleRate: number, fps: number, frames: number, offsetSeconds = 0): FrameFeatures[] {
  const out: FrameFeatures[] = [];
  const hop = sampleRate / fps;
  const win = Math.round(hop * 1.5); // fenêtre un peu plus large qu'une image
  for (let f = 0; f < frames; f++) {
    const center = Math.round((f / fps - offsetSeconds) * sampleRate + hop / 2);
    const a = Math.max(0, center - win / 2);
    const b = Math.min(samples.length, center + win / 2);
    if (b - a < 16) {
      out.push({ rms: 0, zcr: 0 });
      continue;
    }
    let sum = 0;
    let zc = 0;
    let prev = samples[a];
    for (let i = a; i < b; i++) {
      const v = samples[i];
      sum += v * v;
      if ((v >= 0) !== (prev >= 0)) zc++;
      prev = v;
    }
    out.push({ rms: Math.sqrt(sum / (b - a)), zcr: zc / (b - a) });
  }
  return out;
}

function percentile(values: number[], p: number) {
  const v = values.filter((x) => x > 0).sort((x, y) => x - y);
  if (!v.length) return 0;
  return v[Math.min(v.length - 1, Math.floor(p * v.length))];
}

/** Choisit une forme de bouche par image, puis lisse pour éviter le papillonnement. */
export function visemesFromFeatures(feat: FrameFeatures[], sensitivity = 0.5): Viseme[] {
  const peak = percentile(feat.map((f) => f.rms), 0.95) || 1;
  const silence = peak * (0.12 - 0.08 * sensitivity);
  const zcrs = feat.filter((f) => f.rms > silence).map((f) => f.zcr);
  const zHigh = percentile(zcrs, 0.7);
  const zLow = percentile(zcrs, 0.3);
  const raw: Viseme[] = feat.map((f) => {
    if (f.rms <= silence) return 'rest';
    const level = f.rms / peak;
    if (level < 0.3) return 'small';
    if (f.zcr >= zHigh && zHigh > zLow) return 'wide';
    if (f.zcr <= zLow && zHigh > zLow && level > 0.45) return 'round';
    return level > 0.55 ? 'open' : 'small';
  });
  // courte coupure au milieu de la parole = consonne fermée (m, b, p)
  for (let i = 1; i < raw.length - 1; i++) {
    if (raw[i] === 'rest') {
      let j = i;
      while (j < raw.length && raw[j] === 'rest') j++;
      if (j - i <= 2 && raw[i - 1] !== 'rest' && j < raw.length) for (let k = i; k < j; k++) raw[k] = 'closed';
      i = j;
    }
  }
  // creux d'énergie entre deux sons = lèvres qui se touchent ; tenu 2 images pour être lisible
  for (let i = 2; i < raw.length - 2; i++) {
    if (raw[i] === 'rest' || raw[i - 1] === 'rest' || raw[i + 1] === 'rest') continue;
    const before = Math.max(feat[i - 1].rms, feat[i - 2].rms);
    const after = Math.max(feat[i + 1].rms, feat[i + 2].rms);
    const around = Math.min(before, after);
    if (feat[i].rms < 0.6 * around && feat[i].rms < 0.5 * peak) {
      raw[i] = 'closed';
      if (raw[i + 1] !== 'rest') raw[i + 1] = 'closed';
      i++;
    }
  }
  // une forme doit tenir au moins 2 images (sinon l'œil ne la lit pas)
  for (let i = 1; i < raw.length - 1; i++) if (raw[i] !== raw[i - 1] && raw[i] !== raw[i + 1]) raw[i] = raw[i - 1];
  return raw;
}

/** Ne garde qu'une clé à chaque changement de forme. */
export function visemeKeys(visemes: Viseme[], startFrame = 0): { frame: number; viseme: Viseme }[] {
  const keys: { frame: number; viseme: Viseme }[] = [];
  visemes.forEach((v, i) => {
    if (i === 0 || v !== visemes[i - 1]) keys.push({ frame: startFrame + i, viseme: v });
  });
  return keys;
}

/** Correspondance par défaut d'après le nom des dessins (ex. « bouche O », « fermée »). */
export function guessMapping(names: string[]): Record<Viseme, number> {
  // d'abord les noms phonétiques, puis des émotions proches en secours
  const find = (fallback: number, ...res: RegExp[]) => {
    for (const re of res) {
      const i = names.findIndex((n) => re.test(n.toLowerCase()));
      if (i >= 0) return i;
    }
    return fallback;
  };
  const any = Math.min(1, names.length - 1);
  const rest = find(0, /neutre|repos|rest/, /ferm/);
  return {
    rest,
    closed: find(rest, /ferm|closed|mbp/),
    small: find(any, /entrouv|small|petit/),
    open: find(any, /\bouverte?\b|open|\(a\)/, /joie/),
    wide: find(any, /étir|etir|wide|\(i\)/, /colère|colere/),
    round: find(any, /\bo\b|rond|round|\(o\)/, /surprise/),
  };
}
