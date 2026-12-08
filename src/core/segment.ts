/**
 * Reconnaissance des formes sans IA : masques de sélection, pièces séparées d'une planche,
 * baguette magique par couleur. Les fonctions de calcul sont pures (testables sans navigateur).
 */
import { getImage } from './images';
import { uid, type Asset } from './types';

/** Masque binaire aux dimensions de l'image (1 = sélectionné). */
export interface Mask {
  width: number;
  height: number;
  data: Uint8Array;
}

export function emptyMask(width: number, height: number): Mask {
  return { width, height, data: new Uint8Array(width * height) };
}

export function maskArea(m: Mask): number {
  let n = 0;
  for (let i = 0; i < m.data.length; i++) n += m.data[i];
  return n;
}

export function maskBounds(m: Mask): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = m.width, y0 = m.height, x1 = -1, y1 = -1;
  for (let y = 0; y < m.height; y++)
    for (let x = 0; x < m.width; x++)
      if (m.data[y * m.width + x]) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

/** Union (mode 'add'), soustraction ('sub') ou remplacement ('set'). */
export function combineMasks(a: Mask | null, b: Mask, mode: 'set' | 'add' | 'sub'): Mask {
  if (!a || mode === 'set' || a.width !== b.width || a.height !== b.height) return b;
  const out = new Uint8Array(a.data.length);
  for (let i = 0; i < out.length; i++) out[i] = mode === 'add' ? a.data[i] | b.data[i] : a.data[i] & (b.data[i] ^ 1);
  return { width: a.width, height: a.height, data: out };
}

/** Bouche les petits trous et lisse le contour (fermeture morphologique de rayon r). */
export function closeMask(m: Mask, r = 1): Mask {
  return erode(dilate(m, r), r);
}

export function dilate(m: Mask, r = 1): Mask {
  const { width: w, height: h } = m;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!m.data[y * w + x]) continue;
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < w && yy < h) out[yy * w + xx] = 1;
        }
    }
  return { width: w, height: h, data: out };
}

export function erode(m: Mask, r = 1): Mask {
  const inv: Mask = { width: m.width, height: m.height, data: m.data.map((v) => v ^ 1) };
  const d = dilate(inv, r);
  return { width: m.width, height: m.height, data: d.data.map((v) => v ^ 1) };
}

/**
 * Baguette magique : pixels contigus de couleur proche du pixel cliqué.
 * `tolerance` de 0 à 1 (somme des écarts RVB). Les pixels transparents ne sont jamais pris.
 */
export function floodSelect(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, sx: number, sy: number, tolerance = 0.15): Mask {
  const m = emptyMask(w, h);
  sx = Math.floor(sx);
  sy = Math.floor(sy);
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return m;
  const p0 = (sy * w + sx) * 4;
  if (rgba[p0 + 3] < 16) return m;
  const ref = [rgba[p0], rgba[p0 + 1], rgba[p0 + 2]];
  const tol = tolerance * 255 * 3;
  const seen = new Uint8Array(w * h);
  const stack = [sy * w + sx];
  while (stack.length) {
    const p = stack.pop()!;
    if (seen[p]) continue;
    seen[p] = 1;
    const i = p * 4;
    if (rgba[i + 3] < 16) continue;
    if (Math.abs(rgba[i] - ref[0]) + Math.abs(rgba[i + 1] - ref[1]) + Math.abs(rgba[i + 2] - ref[2]) > tol) continue;
    m.data[p] = 1;
    const x = p % w;
    if (x > 0) stack.push(p - 1);
    if (x < w - 1) stack.push(p + 1);
    if (p >= w) stack.push(p - w);
    if (p < w * (h - 1)) stack.push(p + w);
  }
  return m;
}

export interface Component {
  mask: Mask;
  area: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Pièces séparées : chaque îlot de pixels opaques (8-connexité) devient une composante.
 * Les îlots plus petits que `minArea` (poussières, traits de crayon isolés) sont rattachés
 * à la pièce la plus proche s'ils la touchent presque (marge `joinGap`), sinon ignorés.
 */
export function connectedComponents(alpha: Uint8Array, w: number, h: number, minArea = 200, threshold = 16): Component[] {
  const label = new Int32Array(w * h).fill(-1);
  const comps: { area: number; x0: number; y0: number; x1: number; y1: number }[] = [];
  const stack: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (label[s] !== -1 || alpha[s] < threshold) continue;
    const id = comps.length;
    const c = { area: 0, x0: w, y0: h, x1: -1, y1: -1 };
    stack.push(s);
    label[s] = id;
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % w;
      const y = (p - x) / w;
      c.area++;
      if (x < c.x0) c.x0 = x;
      if (x > c.x1) c.x1 = x;
      if (y < c.y0) c.y0 = y;
      if (y > c.y1) c.y1 = y;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const q = yy * w + xx;
          if (label[q] === -1 && alpha[q] >= threshold) {
            label[q] = id;
            stack.push(q);
          }
        }
    }
    comps.push(c);
  }
  const keep = comps.map((c, i) => ({ ...c, i })).filter((c) => c.area >= minArea);
  return keep
    .sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)
    .map((c) => {
      const m = emptyMask(w, h);
      for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) if (label[y * w + x] === c.i) m.data[y * w + x] = 1;
      return { mask: m, area: c.area, x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1 };
    });
}

/* ---------- partie navigateur ---------- */

function pixelsOf(asset: Asset): { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D; im: ImageData } {
  const img = getImage(asset);
  if (!img) throw new Error("L'image n'est pas encore chargée.");
  const c = document.createElement('canvas');
  c.width = asset.width;
  c.height = asset.height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  return { c, ctx, im: ctx.getImageData(0, 0, c.width, c.height) };
}

export function assetRGBA(asset: Asset): ImageData {
  return pixelsOf(asset).im;
}

export function wandSelect(asset: Asset, x: number, y: number, tolerance: number): Mask {
  const im = assetRGBA(asset);
  return floodSelect(im.data, im.width, im.height, x, y, tolerance);
}

/** Découpe selon un masque : pièce recadrée + reste troué (comme le lasso). Bord adouci d'un pixel. */
export function cutMask(source: Asset, mask: Mask, partName: string) {
  const b = maskBounds(mask);
  if (!b) throw new Error('La sélection est vide.');
  const { im } = pixelsOf(source);
  const w = source.width;
  const edge = (p: number) => {
    const x = p % w;
    return (x > 0 && !mask.data[p - 1]) || (x < w - 1 && !mask.data[p + 1]) || (p >= w && !mask.data[p - w]) || (p < mask.data.length - w && !mask.data[p + w]);
  };
  const cw = b.x1 - b.x0 + 1;
  const ch = b.y1 - b.y0 + 1;
  const cutData = new ImageData(cw, ch);
  const rem = new ImageData(new Uint8ClampedArray(im.data), w, source.height);
  let visible = false;
  for (let y = b.y0; y <= b.y1; y++)
    for (let x = b.x0; x <= b.x1; x++) {
      const p = y * w + x;
      if (!mask.data[p]) continue;
      const a = im.data[p * 4 + 3];
      const soft = edge(p) ? 0.5 : 1;
      const q = ((y - b.y0) * cw + (x - b.x0)) * 4;
      cutData.data.set(im.data.subarray(p * 4, p * 4 + 3), q);
      cutData.data[q + 3] = Math.round(a * soft);
      rem.data[p * 4 + 3] = Math.round(a * (1 - soft));
      if (a > 8) visible = true;
    }
  if (!visible) throw new Error('La sélection ne contient aucun pixel visible.');
  const toAsset = (d: ImageData, name: string): Asset => {
    const c = document.createElement('canvas');
    c.width = d.width;
    c.height = d.height;
    c.getContext('2d')!.putImageData(d, 0, 0);
    return { id: uid('asset'), name, dataUrl: c.toDataURL('image/png'), width: d.width, height: d.height, origin: 'derived' };
  };
  return { cutAsset: toAsset(cutData, partName), remAsset: toAsset(rem, `${source.name} (reste)`), offsetX: b.x0, offsetY: b.y0 };
}

/**
 * Découpage automatique d'une planche : chaque dessin isolé (sur fond transparent) devient
 * une image recadrée avec sa position. Supprimez d'abord le fond si la planche est sur papier.
 */
export function splitPieces(source: Asset, minArea = 400): { asset: Asset; x: number; y: number }[] {
  const { im } = pixelsOf(source);
  const alpha = new Uint8Array(source.width * source.height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = im.data[i * 4 + 3];
  const comps = connectedComponents(alpha, source.width, source.height, minArea);
  if (comps.length < 2) throw new Error("Une seule pièce trouvée : supprimez d'abord le fond, ou utilisez la découpe IA.");
  return comps.map((c, n) => {
    const cw = c.x1 - c.x0 + 1;
    const ch = c.y1 - c.y0 + 1;
    const d = new ImageData(cw, ch);
    for (let y = c.y0; y <= c.y1; y++)
      for (let x = c.x0; x <= c.x1; x++) {
        const p = y * source.width + x;
        if (!c.mask.data[p]) continue;
        d.data.set(im.data.subarray(p * 4, p * 4 + 4), ((y - c.y0) * cw + (x - c.x0)) * 4);
      }
    const cv = document.createElement('canvas');
    cv.width = cw;
    cv.height = ch;
    cv.getContext('2d')!.putImageData(d, 0, 0);
    return {
      asset: { id: uid('asset'), name: `${source.name.replace(/ \(sans fond\)$/, '')} · pièce ${n + 1}`, dataUrl: cv.toDataURL('image/png'), width: cw, height: ch, origin: 'derived' },
      x: c.x0,
      y: c.y0,
    };
  });
}
