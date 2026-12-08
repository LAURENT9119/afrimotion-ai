import type { Asset } from './types';

/** Cache d'images décodées, partagé par la vue et l'export. */
const cache = new Map<string, HTMLImageElement>();
const listeners = new Set<() => void>();

export function onImagesLoaded(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getImage(asset: Asset): HTMLImageElement | null {
  let img = cache.get(asset.id);
  if (!img) {
    img = new Image();
    img.onload = () => listeners.forEach((l) => l());
    img.src = asset.dataUrl;
    cache.set(asset.id, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export async function ensureImages(assets: Asset[]): Promise<void> {
  await Promise.all(
    assets.map((a) => {
      getImage(a);
      const img = cache.get(a.id)!;
      return img.complete ? Promise.resolve() : img.decode().catch(() => undefined);
    }),
  );
}

const MAX_IMPORT_DIM = 8192;
const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp'];

/** Lit un fichier image importé, vérifie type et taille, et renvoie un Asset. */
export async function readImageFile(file: File, id: string): Promise<Asset> {
  if (!ACCEPTED.includes(file.type)) {
    throw new Error(`Format non pris en charge (${file.type || 'inconnu'}). Utilisez PNG, JPEG ou WebP.`);
  }
  if (file.size > 100 * 1024 * 1024) throw new Error('Fichier trop volumineux (100 Mo maximum).');
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Lecture du fichier impossible.'));
    r.readAsDataURL(file);
  });
  const img = new Image();
  img.src = dataUrl;
  try {
    await img.decode();
  } catch {
    throw new Error("L'image est corrompue ou illisible.");
  }
  if (img.naturalWidth > MAX_IMPORT_DIM || img.naturalHeight > MAX_IMPORT_DIM) {
    throw new Error(`Image trop grande (${img.naturalWidth}×${img.naturalHeight}). Maximum ${MAX_IMPORT_DIM} px.`);
  }
  return {
    id,
    name: file.name,
    dataUrl,
    width: img.naturalWidth,
    height: img.naturalHeight,
    origin: 'import',
  };
}

/** Lecture de l'opacité des pixels d'une image (mise en cache). */
const alphaCache = new Map<string, { data: Uint8ClampedArray; w: number; h: number }>();
export function getAlphaSampler(asset: Asset): ((x: number, y: number) => number) | null {
  let entry = alphaCache.get(asset.id);
  if (!entry) {
    const img = getImage(asset);
    if (!img) return null;
    const c = document.createElement('canvas');
    c.width = asset.width;
    c.height = asset.height;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0);
    entry = { data: ctx.getImageData(0, 0, asset.width, asset.height).data, w: asset.width, h: asset.height };
    alphaCache.set(asset.id, entry);
  }
  const { data, w, h } = entry;
  return (x, y) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= w || iy >= h) return 0;
    return data[(iy * w + ix) * 4 + 3];
  };
}
