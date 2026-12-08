import { getImage } from './images';
import { dilate } from './segment';
import { uid, type Asset } from './types';

/**
 * Découpe manuelle au lasso (en attendant la segmentation IA) :
 * renvoie la pièce découpée et le reste de l'image, en coordonnées locales du calque.
 * L'image d'origine n'est jamais modifiée.
 */
export async function cutPolygon(source: Asset, polygon: [number, number][], partName: string) {
  const img = getImage(source);
  if (!img) throw new Error("L'image n'est pas encore chargée.");
  if (polygon.length < 3) throw new Error('Tracez au moins trois points.');

  const xs = polygon.map((p) => p[0]);
  const ys = polygon.map((p) => p[1]);
  const x0 = Math.max(0, Math.floor(Math.min(...xs)));
  const y0 = Math.max(0, Math.floor(Math.min(...ys)));
  const x1 = Math.min(source.width, Math.ceil(Math.max(...xs)));
  const y1 = Math.min(source.height, Math.ceil(Math.max(...ys)));
  if (x1 - x0 < 2 || y1 - y0 < 2) throw new Error('La zone tracée est en dehors de l’image.');

  const path = new Path2D();
  polygon.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
  path.closePath();

  // pièce découpée
  const cut = document.createElement('canvas');
  cut.width = x1 - x0;
  cut.height = y1 - y0;
  const cctx = cut.getContext('2d')!;
  cctx.translate(-x0, -y0);
  cctx.clip(path);
  cctx.drawImage(img, 0, 0);
  if (!hasOpaquePixel(cctx, cut.width, cut.height)) throw new Error('La zone tracée ne contient aucun pixel visible.');

  // reste de l'image (trou à l'endroit de la pièce)
  const rem = document.createElement('canvas');
  rem.width = source.width;
  rem.height = source.height;
  const rctx = rem.getContext('2d')!;
  rctx.drawImage(img, 0, 0);
  rctx.globalCompositeOperation = 'destination-out';
  rctx.fill(path);

  const cutAsset: Asset = { id: uid('asset'), name: partName, dataUrl: cut.toDataURL('image/png'), width: cut.width, height: cut.height, origin: 'derived' };
  const remAsset: Asset = { id: uid('asset'), name: `${source.name} (reste)`, dataUrl: rem.toDataURL('image/png'), width: rem.width, height: rem.height, origin: 'derived' };
  return { cutAsset, remAsset, offsetX: x0, offsetY: y0 };
}

function hasOpaquePixel(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const d = ctx.getImageData(0, 0, w, h).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 8) return true;
  return false;
}

/** Test de pixel : vrai si le point local (x,y) de l'image est opaque. */
const hitCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
export function isOpaqueAt(asset: Asset, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= asset.width || y >= asset.height) return false;
  const img = getImage(asset);
  if (!img || !hitCanvas) return true;
  hitCanvas.width = 1;
  hitCanvas.height = 1;
  const ctx = hitCanvas.getContext('2d', { willReadFrequently: true })!;
  ctx.clearRect(0, 0, 1, 1);
  ctx.drawImage(img, -Math.floor(x), -Math.floor(y));
  return ctx.getImageData(0, 0, 1, 1).data[3] > 16;
}

function canvasOf(asset: Asset): { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const img = getImage(asset);
  if (!img) throw new Error("L'image n'est pas encore chargée.");
  const c = document.createElement('canvas');
  c.width = asset.width;
  c.height = asset.height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  return { c, ctx };
}

/**
 * Gomme magique : rend transparents les pixels de couleur proche, reliés aux points de départ
 * (remplissage par diffusion). Sans graines, part de tout le tour de l'image : retire un fond uni
 * (papier blanc d'une planche) sans toucher aux blancs enfermés dans le dessin (col, yeux).
 * Le bord est adouci d'un pixel. L'image d'origine n'est pas modifiée.
 */
export function removeBackground(source: Asset, tolerance = 0.12, seeds?: [number, number][]): Asset {
  const { c, ctx } = canvasOf(source);
  const w = c.width;
  const h = c.height;
  const im = ctx.getImageData(0, 0, w, h);
  const d = im.data;
  const visited = new Uint8Array(w * h);
  const removed = new Uint8Array(w * h);
  const tol = Math.round(tolerance * 255 * 3);
  const stack: number[] = [];
  const pushSeed = (x: number, y: number) => {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    stack.push(y * w + x);
  };
  if (seeds?.length) seeds.forEach(([x, y]) => pushSeed(x, y));
  else {
    for (let x = 0; x < w; x++) {
      pushSeed(x, 0);
      pushSeed(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      pushSeed(0, y);
      pushSeed(w - 1, y);
    }
  }
  // couleur de référence : moyenne des graines opaques
  let rr = 0, gg = 0, bb = 0, n = 0;
  for (const p of stack) {
    if (d[p * 4 + 3] < 10) continue;
    rr += d[p * 4];
    gg += d[p * 4 + 1];
    bb += d[p * 4 + 2];
    n++;
  }
  if (!n) n = 1;
  const ref = [rr / n, gg / n, bb / n];
  const near = (p: number) =>
    d[p * 4 + 3] < 10 || Math.abs(d[p * 4] - ref[0]) + Math.abs(d[p * 4 + 1] - ref[1]) + Math.abs(d[p * 4 + 2] - ref[2]) <= tol;
  while (stack.length) {
    const p = stack.pop()!;
    if (visited[p]) continue;
    visited[p] = 1;
    if (!near(p)) continue;
    removed[p] = 1;
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) stack.push(p - 1);
    if (x < w - 1) stack.push(p + 1);
    if (y > 0) stack.push(p - w);
    if (y < h - 1) stack.push(p + w);
  }
  let count = 0;
  for (let p = 0; p < w * h; p++) if (removed[p]) {
    d[p * 4 + 3] = 0;
    count++;
  }
  // bord : le trait anti-aliasé est mêlé au papier. On « démélange » la couleur du fond
  // (clé par différence de couleur) sur 2 px pour éviter le liseré blanc autour du personnage.
  const near2 = dilate({ width: w, height: h, data: removed }, 2).data;
  const edgeTol = Math.max(tol * 3, 120);
  for (let p = 0; p < w * h; p++) {
    if (removed[p] || !near2[p]) continue;
    const i = p * 4;
    const diff = Math.abs(d[i] - ref[0]) + Math.abs(d[i + 1] - ref[1]) + Math.abs(d[i + 2] - ref[2]);
    const t = Math.max(0, Math.min(0.95, 1 - diff / edgeTol)); // part de papier dans ce pixel
    if (t <= 0) continue;
    for (let c = 0; c < 3; c++) d[i + c] = Math.max(0, Math.min(255, Math.round((d[i + c] - t * ref[c]) / (1 - t))));
    d[i + 3] = Math.round(d[i + 3] * (1 - t));
  }
  if (!count) throw new Error('Aucun pixel de fond trouvé : augmentez la tolérance ou cliquez sur le fond.');
  ctx.putImageData(im, 0, 0);
  return { id: uid('asset'), name: `${source.name.replace(/ \(sans fond\)$/, '')} (sans fond)`, dataUrl: c.toDataURL('image/png'), width: w, height: h, origin: 'derived' };
}

/** Redimensionne une image (nouvelle image dérivée, rééchantillonnage de qualité). */
export function resizeAsset(source: Asset, factor: number): Asset {
  const img = getImage(source);
  if (!img) throw new Error("L'image n'est pas encore chargée.");
  const w = Math.max(1, Math.round(source.width * factor));
  const h = Math.max(1, Math.round(source.height * factor));
  if (w > 8192 || h > 8192) throw new Error('Taille maximale : 8192 px.');
  // réductions successives par moitié pour éviter le crénelage
  let cur: CanvasImageSource = img;
  let cw = source.width;
  let ch = source.height;
  while (cw / 2 > w && ch / 2 > h) {
    const t = document.createElement('canvas');
    t.width = Math.round(cw / 2);
    t.height = Math.round(ch / 2);
    const tctx = t.getContext('2d')!;
    tctx.imageSmoothingQuality = 'high';
    tctx.drawImage(cur, 0, 0, t.width, t.height);
    cur = t;
    cw = t.width;
    ch = t.height;
  }
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(cur, 0, 0, w, h);
  return { id: uid('asset'), name: `${source.name} (${Math.round(factor * 100)} %)`, dataUrl: c.toDataURL('image/png'), width: w, height: h, origin: 'derived' };
}

/** Recadre l'image sur ses pixels visibles ; renvoie aussi le décalage. */
export function trimAsset(source: Asset): { asset: Asset; dx: number; dy: number } {
  const { c, ctx } = canvasOf(source);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++)
      if (d[(y * c.width + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) throw new Error('Image entièrement transparente.');
  const t = document.createElement('canvas');
  t.width = x1 - x0 + 1;
  t.height = y1 - y0 + 1;
  t.getContext('2d')!.drawImage(c, -x0, -y0);
  return { asset: { id: uid('asset'), name: source.name, dataUrl: t.toDataURL('image/png'), width: t.width, height: t.height, origin: 'derived' }, dx: x0, dy: y0 };
}
