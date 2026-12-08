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

/* ---------- storyboard : détection des cases ---------- */

export interface Panel {
  x: number;
  y: number;
  width: number;
  height: number;
}

function luminance(d: Uint8ClampedArray | Uint8Array, i: number) {
  const a = d[i + 3] / 255;
  return (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) * a + 255 * (1 - a);
}

/**
 * Trouve les cases d'une planche de storyboard : les traits longs (cadres, grille) et les
 * grands fonds sombres servent de murs ; chaque zone fermée, rectangulaire et au format
 * paysage devient une case. Ordre de lecture : rangées de haut en bas, puis de gauche à droite.
 */
export function detectPanels(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, opts: { minAspect?: number; maxAspect?: number; minAreaRatio?: number } = {}): Panel[] {
  const minAspect = opts.minAspect ?? 1.1;
  const maxAspect = opts.maxAspect ?? 2.8;
  const minArea = (opts.minAreaRatio ?? 0.008) * w * h;
  const dark = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) dark[p] = luminance(rgba, p * 4) < 150 ? 1 : 0;
  const wall = new Uint8Array(w * h);
  const hRun = Math.max(20, Math.round(w * 0.2));
  const vRun = Math.max(20, Math.round(h * 0.1));
  for (let y = 0; y < h; y++) {
    let start = -1;
    for (let x = 0; x <= w; x++) {
      const d = x < w && dark[y * w + x];
      if (d && start < 0) start = x;
      if (!d && start >= 0) {
        if (x - start >= hRun) for (let k = start; k < x; k++) wall[y * w + k] = 1;
        start = -1;
      }
    }
  }
  for (let x = 0; x < w; x++) {
    let start = -1;
    for (let y = 0; y <= h; y++) {
      const d = y < h && dark[y * w + x];
      if (d && start < 0) start = y;
      if (!d && start >= 0) {
        if (y - start >= vRun) for (let k = start; k < y; k++) wall[k * w + x] = 1;
        start = -1;
      }
    }
  }
  // murs épaissis d'un pixel pour fermer les traits scannés un peu irréguliers
  const walls = dilate({ width: w, height: h, data: wall }, 1).data;
  const label = new Int32Array(w * h).fill(-1);
  const panels: (Panel & { area: number })[] = [];
  const stack: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (walls[s] || label[s] !== -1) continue;
    let area = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
    label[s] = s;
    stack.push(s);
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % w;
      const y = (p - x) / w;
      area++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
      for (const q of nb) if (q >= 0 && !walls[q] && label[q] === -1) {
        label[q] = s;
        stack.push(q);
      }
    }
    const bw = x1 - x0 + 1;
    const bh = y1 - y0 + 1;
    const aspect = bw / bh;
    // une case : assez grande, bien remplie (rectangle), au format image
    if (area >= minArea && area / (bw * bh) > 0.8 && aspect >= minAspect && aspect <= maxAspect && bw < w * 0.98) panels.push({ x: x0, y: y0, width: bw, height: bh, area });
  }
  const found = regularizeGrid(
    panels.map(({ x, y, width, height }) => ({ x, y, width, height })),
    rgba,
    w,
    h,
  );
  // ordre de lecture par rangées
  return readingOrder(found);
}

function median(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function readingOrder(panels: Panel[]): Panel[] {
  panels = [...panels].sort((a, b) => a.y - b.y);
  const rows: Panel[][] = [];
  for (const p of panels) {
    const row = rows.find((r) => Math.abs(r[0].y + r[0].height / 2 - (p.y + p.height / 2)) < r[0].height / 2);
    if (row) row.push(p);
    else rows.push([p]);
  }
  return rows.flatMap((r) => r.sort((a, b) => a.x - b.x));
}

/**
 * Planche en grille : une case dont un objet sombre touche le bord est trouvée trop étroite,
 * une case coupée par un poteau noir n'est pas trouvée. On complète avec la taille commune.
 */
export function regularizeGrid(panels: Panel[], rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): Panel[] {
  if (panels.length < 4) return panels;
  const mw = median(panels.map((p) => p.width));
  const mh = median(panels.map((p) => p.height));
  const same = (a: number, b: number, tol = 0.04) => Math.abs(a - b) <= b * tol;
  const full = panels.filter((p) => same(p.width, mw) && same(p.height, mh));
  if (full.length < panels.length * 0.6) return panels;
  const cluster = (vals: number[], tol: number) => {
    const out: number[][] = [];
    for (const v of [...vals].sort((a, b) => a - b)) {
      const c = out.find((g) => Math.abs(g[0] - v) < tol);
      if (c) c.push(v);
      else out.push([v]);
    }
    return out.map((g) => g.reduce((s, v) => s + v, 0) / g.length);
  };
  const cols = cluster(full.map((p) => p.x), mw * 0.3);
  const rows = cluster(full.map((p) => p.y), mh * 0.3);
  const out: Panel[] = [];
  const has = (cx: number, ry: number) => out.some((p) => Math.abs(p.x + p.width / 2 - (cx + mw / 2)) < mw * 0.5 && Math.abs(p.y + p.height / 2 - (ry + mh / 2)) < mh * 0.5);
  for (const p of panels) {
    if (same(p.height, mh) && p.width < mw * 0.96) {
      const col = cols.find((c) => Math.abs(c - p.x) < mw * 0.04);
      const x = col !== undefined ? p.x : p.x + p.width - mw;
      out.push({ x: Math.max(0, Math.round(x)), y: p.y, width: Math.round(Math.min(mw, w - x)), height: p.height });
    } else out.push(p);
  }
  for (const ry of rows)
    for (const cx of cols) {
      if (has(cx, ry)) continue;
      const x = Math.round(cx), y = Math.round(ry);
      if (x + mw > w || y + mh > h) continue;
      // une vraie case contient un dessin : la valeur varie (pas un aplat de fond)
      let s = 0, s2 = 0, n = 0;
      for (let yy = y; yy < y + mh; yy += 4)
        for (let xx = x; xx < x + mw; xx += 4) {
          const l = luminance(rgba, (yy * w + xx) * 4);
          s += l;
          s2 += l * l;
          n++;
        }
      const mean = s / n;
      if (Math.sqrt(s2 / n - mean * mean) > 25 && mean > 60) out.push({ x, y, width: Math.round(mw), height: Math.round(mh) });
    }
  return out;
}


/* ---------- mise en couleur : pot de peinture sur un dessin au trait ---------- */

/**
 * Remplit la zone fermée par les traits autour du point cliqué. La couleur est multipliée par la
 * valeur du crayon (les ombrages et les traits restent visibles, comme un calque « produit »).
 * `gap` ferme les petites ouvertures du trait (en pixels). Renvoie le nombre de pixels peints.
 */
export function paintFill(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  sx: number,
  sy: number,
  color: [number, number, number],
  opts: { gap?: number; lineThreshold?: number } = {},
): number {
  const gap = opts.gap ?? 2;
  const thr = opts.lineThreshold ?? 110;
  const line = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) line[p] = rgba[p * 4 + 3] > 16 && luminance(rgba, p * 4) < thr ? 1 : 0;
  const walls = gap > 0 ? dilate({ width: w, height: h, data: line }, gap).data : line;
  sx = Math.floor(sx);
  sy = Math.floor(sy);
  if (sx < 0 || sy < 0 || sx >= w || sy >= h || walls[sy * w + sx]) return 0;
  const region = new Uint8Array(w * h);
  const stack = [sy * w + sx];
  while (stack.length) {
    const p = stack.pop()!;
    if (region[p] || walls[p] || rgba[p * 4 + 3] < 16) continue;
    region[p] = 1;
    const x = p % w;
    if (x > 0) stack.push(p - 1);
    if (x < w - 1) stack.push(p + 1);
    if (p >= w) stack.push(p - w);
    if (p < w * (h - 1)) stack.push(p + w);
  }
  // la couleur glisse sous les traits épaissis (comme une mise en couleur sous l'encrage)
  const grown = gap > 0 ? dilate({ width: w, height: h, data: region }, gap + 1).data : region;
  let n = 0;
  for (let p = 0; p < w * h; p++) {
    if (!grown[p] || rgba[p * 4 + 3] < 16) continue;
    if (!region[p] && !line[p] && !walls[p]) continue;
    const i = p * 4;
    const l = Math.min(1, luminance(rgba, i) / 245);
    rgba[i] = Math.round(color[0] * l);
    rgba[i + 1] = Math.round(color[1] * l);
    rgba[i + 2] = Math.round(color[2] * l);
    n++;
  }
  return n;
}

export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  const v = m ? parseInt(m[1], 16) : 0;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** Version navigateur : renvoie une nouvelle image peinte (l'originale reste dans l'historique). */
export function paintAsset(source: Asset, x: number, y: number, color: string, gap = 2): { asset: Asset; painted: number } {
  const { c, ctx, im } = pixelsOf(source);
  const painted = paintFill(im.data, im.width, im.height, x, y, hexToRgb(color), { gap });
  if (!painted) throw new Error('Rien à peindre ici : cliquez à l’intérieur d’une zone fermée par le trait.');
  ctx.putImageData(im, 0, 0);
  return { asset: { id: uid('asset'), name: source.name.replace(/ \(couleur\)$/, '') + ' (couleur)', dataUrl: c.toDataURL('image/png'), width: c.width, height: c.height, origin: 'derived' }, painted };
}

/** Découpe chaque case en image séparée. */
export function cropPanels(source: Asset, panels: Panel[]): Asset[] {
  const img = getImage(source);
  if (!img) throw new Error("L'image n'est pas encore chargée.");
  return panels.map((p, i) => {
    const c = document.createElement('canvas');
    c.width = p.width;
    c.height = p.height;
    c.getContext('2d')!.drawImage(img, -p.x, -p.y);
    return { id: uid('asset'), name: `Plan ${i + 1}`, dataUrl: c.toDataURL('image/png'), width: p.width, height: p.height, origin: 'derived' as const };
  });
}

/**
 * Légende d'une case (dialogue écrit sous l'image, comme « ...you should of... ») :
 * zone d'écriture juste sous la case, avant la case suivante. null s'il n'y a rien.
 */
export function findCaption(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, panel: Panel, panels: Panel[]): Panel | null {
  const y0 = panel.y + panel.height + 3;
  const below = panels.filter((p) => p.y > panel.y + panel.height / 2 && p.x < panel.x + panel.width && p.x + p.width > panel.x).map((p) => p.y);
  const y1 = Math.min(h, below.length ? Math.min(...below) - 3 : y0 + Math.round(panel.height * 0.25), y0 + Math.round(panel.height * 0.3));
  if (y1 - y0 < 8) return null;
  const x0 = panel.x;
  const x1 = Math.min(w, panel.x + panel.width);
  const lums: number[] = [];
  for (let y = y0; y < y1; y += 3) for (let x = x0; x < x1; x += 3) lums.push(luminance(rgba, (y * w + x) * 4));
  lums.sort((a, b) => a - b);
  const bg = lums[Math.floor(lums.length / 2)];
  let bx0 = x1, by0 = y1, bx1 = -1, by1 = -1, n = 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++)
      if (Math.abs(luminance(rgba, (y * w + x) * 4) - bg) > 70) {
        n++;
        if (x < bx0) bx0 = x;
        if (x > bx1) bx1 = x;
        if (y < by0) by0 = y;
        if (y > by1) by1 = y;
      }
  if (n < 30 || bx1 < 0) return null;
  // une légende est une ligne d'écriture : plus large que haute
  if (bx1 - bx0 < (by1 - by0) * 1.5) return null;
  const pad = Math.round(Math.max(6, (by1 - by0) * 0.4));
  const cx0 = Math.max(0, bx0 - pad * 2), cy0 = Math.max(0, by0 - pad), cx1 = Math.min(w, bx1 + pad * 2), cy1 = Math.min(h, by1 + pad);
  return { x: cx0, y: cy0, width: cx1 - cx0, height: cy1 - cy0 };
}

/**
 * Centre d'intérêt d'une case (où pousser la caméra) : barycentre des zones les plus dessinées
 * (beaucoup de traits fins : visages, mains), en coordonnées 0..1 de la case.
 */
export function interestPoint(rgba: Uint8ClampedArray | Uint8Array, w: number, panel: Panel): { x: number; y: number } {
  const cell = Math.max(8, Math.round(panel.width / 24));
  let sx = 0, sy = 0, sw = 0;
  for (let cy = panel.y; cy + cell <= panel.y + panel.height; cy += cell)
    for (let cx = panel.x; cx + cell <= panel.x + panel.width; cx += cell) {
      let edges = 0;
      for (let y = cy; y < cy + cell; y += 2)
        for (let x = cx + 1; x < cx + cell; x += 2) edges += Math.abs(luminance(rgba, (y * w + x) * 4) - luminance(rgba, (y * w + x - 1) * 4)) > 40 ? 1 : 0;
      const wgt = edges * edges;
      sx += (cx + cell / 2) * wgt;
      sy += (cy + cell / 2) * wgt;
      sw += wgt;
    }
  if (!sw) return { x: 0.5, y: 0.45 };
  const x = (sx / sw - panel.x) / panel.width;
  const y = (sy / sw - panel.y) / panel.height;
  // on reste près du centre : un mouvement doux, jamais hors de l'image
  return { x: 0.5 + (x - 0.5) * 0.7, y: 0.5 + (y - 0.5) * 0.7 };
}
