import { readPsd, type Layer as PsdLayer } from 'ag-psd';
import { uid, type Asset } from './types';

export interface PsdPart {
  asset: Asset;
  x: number;
  y: number;
  visible: boolean;
}

export interface PsdResult {
  width: number;
  height: number;
  /** Du plus en arrière au plus en avant. */
  parts: PsdPart[];
}

const MAX = 8192;

/**
 * Lit un PSD avec ses calques : chaque calque (y compris dans les groupes) devient
 * une pièce placée à sa position d'origine. C'est le format habituel d'un personnage
 * déjà découpé pour l'animation cut-out.
 */
export async function readPsdFile(file: File): Promise<PsdResult> {
  if (file.size > 300 * 1024 * 1024) throw new Error('PSD trop volumineux (300 Mo maximum).');
  let psd;
  try {
    psd = readPsd(await file.arrayBuffer(), { skipThumbnail: true, skipCompositeImageData: true, skipLinkedFilesData: true });
  } catch (e) {
    throw new Error(`PSD illisible : ${(e as Error).message}`);
  }
  if (psd.width > MAX || psd.height > MAX) throw new Error(`PSD trop grand (${psd.width}×${psd.height}). Maximum ${MAX} px.`);
  const parts: PsdPart[] = [];
  const walk = (layers: PsdLayer[] | undefined, prefix: string, parentHidden: boolean) => {
    for (const l of layers ?? []) {
      const name = (l.name ?? 'Calque').slice(0, 60);
      const hidden = parentHidden || !!l.hidden;
      if (l.children) {
        walk(l.children, `${prefix}${name} / `, hidden);
        continue;
      }
      const c = l.canvas;
      if (!c || !c.width || !c.height) continue;
      const canvas = c as HTMLCanvasElement;
      parts.push({
        asset: {
          id: uid('asset'),
          name: `${prefix}${name}`,
          dataUrl: canvas.toDataURL('image/png'),
          width: canvas.width,
          height: canvas.height,
          origin: 'import',
        },
        x: l.left ?? 0,
        y: l.top ?? 0,
        visible: !hidden,
      });
    }
  };
  walk(psd.children, '', false);
  if (!parts.length) throw new Error('Ce PSD ne contient aucun calque de pixels.');
  return { width: psd.width, height: psd.height, parts };
}
