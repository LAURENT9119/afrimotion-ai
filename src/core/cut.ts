import { getImage } from './images';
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
