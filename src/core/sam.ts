/**
 * Découpe IA avec SAM 2 (Segment Anything 2.1, Meta, licence Apache 2.0), exécuté en local
 * dans le navigateur via onnxruntime-web (WebGPU si présent, sinon WebAssembly).
 * L'IA ne dessine rien : elle propose un masque à partir des clics de l'artiste, qui valide.
 *
 * Modèle : paire encodeur/décodeur ONNX (sortie « image_embed », « high_res_feats_0/1 »).
 * Téléchargé une fois puis gardé dans le cache du navigateur, ou chargé depuis des fichiers locaux.
 */
import type { InferenceSession, Tensor } from 'onnxruntime-web';
import type { Mask } from './segment';

export const SAM_SIZE = 1024;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

export const DEFAULT_SAM_SOURCE = {
  name: 'SAM 2.1 Hiera Tiny (≈ 150 Mo)',
  encoder: 'https://huggingface.co/SharpAI/sam2-hiera-tiny-onnx/resolve/main/encoder.onnx',
  decoder: 'https://huggingface.co/SharpAI/sam2-hiera-tiny-onnx/resolve/main/decoder.onnx',
};

export interface SamPoint {
  x: number;
  y: number;
  /** 1 = sur l'objet, 0 = à exclure. */
  label: 0 | 1;
}

/* ---------- calculs purs (testés) ---------- */

/** Image RVBA (w×h) → tenseur 1×3×1024×1024 normalisé (redimensionnement bilinéaire, comme SAM 2). */
export function preprocess(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, size = SAM_SIZE): Float32Array {
  const out = new Float32Array(3 * size * size);
  const plane = size * size;
  for (let y = 0; y < size; y++) {
    const fy = Math.min(h - 1, Math.max(0, ((y + 0.5) * h) / size - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(h - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < size; x++) {
      const fx = Math.min(w - 1, Math.max(0, ((x + 0.5) * w) / size - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(w - 1, x0 + 1);
      const tx = fx - x0;
      for (let c = 0; c < 3; c++) {
        // pixel transparent = blanc (comme une planche sur papier)
        const px = (xx: number, yy: number) => {
          const i = (yy * w + xx) * 4;
          const a = rgba[i + 3] / 255;
          return rgba[i + c] * a + 255 * (1 - a);
        };
        const v = (px(x0, y0) * (1 - tx) + px(x1, y0) * tx) * (1 - ty) + (px(x0, y1) * (1 - tx) + px(x1, y1) * tx) * ty;
        out[c * plane + y * size + x] = (v / 255 - MEAN[c]) / STD[c];
      }
    }
  }
  return out;
}

/** Coordonnées image → coordonnées du modèle (1024×1024). */
export function toModelCoords(points: SamPoint[], w: number, h: number, size = SAM_SIZE): { coords: Float32Array; labels: Float32Array } {
  const coords = new Float32Array(points.length * 2);
  const labels = new Float32Array(points.length);
  points.forEach((p, i) => {
    coords[i * 2] = (p.x * size) / w;
    coords[i * 2 + 1] = (p.y * size) / h;
    labels[i] = p.label;
  });
  return { coords, labels };
}

/** Logits basse résolution (lw×lh) → masque à la taille de l'image (bilinéaire, seuil 0). */
export function logitsToMask(logits: Float32Array, lw: number, lh: number, w: number, h: number, offset = 0): Mask {
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(lh - 1, Math.max(0, ((y + 0.5) * lh) / h - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(lh - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(lw - 1, Math.max(0, ((x + 0.5) * lw) / w - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(lw - 1, x0 + 1);
      const tx = fx - x0;
      const g = (xx: number, yy: number) => logits[offset + yy * lw + xx];
      const v = (g(x0, y0) * (1 - tx) + g(x1, y0) * tx) * (1 - ty) + (g(x0, y1) * (1 - tx) + g(x1, y1) * tx) * ty;
      data[y * w + x] = v > 0 ? 1 : 0;
    }
  }
  return { width: w, height: h, data };
}

/** Choisit le meilleur des masques proposés (score IoU prédit le plus haut). */
export function bestMaskIndex(scores: ArrayLike<number>): number {
  let best = 0;
  for (let i = 1; i < scores.length; i++) if (scores[i] > scores[best]) best = i;
  return best;
}

/* ---------- moteur (navigateur) ---------- */

type Ort = typeof import('onnxruntime-web');
let ortPromise: Promise<Ort> | null = null;
function loadOrt(): Promise<Ort> {
  ortPromise ??= import('onnxruntime-web/webgpu').then((m) => {
    const ort = m as unknown as Ort;
    ort.env.wasm.numThreads = Math.min(4, navigator.hardwareConcurrency || 1);
    return ort;
  });
  return ortPromise;
}

export type ModelBytes = { encoder: ArrayBuffer | Uint8Array; decoder: ArrayBuffer | Uint8Array };

async function fetchCached(url: string, onProgress?: (loaded: number, total: number) => void): Promise<Uint8Array> {
  const cache = typeof caches !== 'undefined' ? await caches.open('afrimotion-models') : null;
  const hit = await cache?.match(url);
  if (hit) return new Uint8Array(await hit.arrayBuffer());
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Téléchargement du modèle impossible (${res.status}).`);
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onProgress?.(loaded, total);
  }
  const bytes = new Uint8Array(loaded);
  let o = 0;
  for (const c of chunks) {
    bytes.set(c, o);
    o += c.length;
  }
  await cache?.put(url, new Response(bytes.slice()));
  return bytes;
}

export class SamEngine {
  private encoder: InferenceSession;
  private decoder: InferenceSession;
  private ort: Ort;
  /** Embeddings mis en cache par image (l'encodage est l'étape lente). */
  private embeds = new Map<string, Record<string, Tensor>>();
  readonly backend: string;

  private constructor(ort: Ort, enc: InferenceSession, dec: InferenceSession, backend: string) {
    this.ort = ort;
    this.encoder = enc;
    this.decoder = dec;
    this.backend = backend;
  }

  static async create(bytes: ModelBytes): Promise<SamEngine> {
    const ort = await loadOrt();
    const providers: string[] = typeof navigator !== 'undefined' && 'gpu' in navigator ? ['webgpu', 'wasm'] : ['wasm'];
    const toU8 = (b: ArrayBuffer | Uint8Array) => (b instanceof Uint8Array ? b : new Uint8Array(b));
    let enc: InferenceSession;
    let backend = providers[0];
    try {
      enc = await ort.InferenceSession.create(toU8(bytes.encoder), { executionProviders: providers });
    } catch {
      backend = 'wasm';
      enc = await ort.InferenceSession.create(toU8(bytes.encoder), { executionProviders: ['wasm'] });
    }
    const dec = await ort.InferenceSession.create(toU8(bytes.decoder), { executionProviders: ['wasm'] });
    return new SamEngine(ort, enc, dec, backend);
  }

  static async fromUrls(src = DEFAULT_SAM_SOURCE, onProgress?: (fraction: number) => void): Promise<SamEngine> {
    const prog = [0, 0];
    const tot = [0, 0];
    const report = (i: number) => (l: number, t: number) => {
      prog[i] = l;
      tot[i] = t;
      if (tot[0] && tot[1]) onProgress?.((prog[0] + prog[1]) / (tot[0] + tot[1]));
    };
    const [encoder, decoder] = await Promise.all([fetchCached(src.encoder, report(0)), fetchCached(src.decoder, report(1))]);
    return SamEngine.create({ encoder, decoder });
  }

  async encode(key: string, rgba: Uint8ClampedArray, w: number, h: number) {
    if (this.embeds.has(key)) return;
    const input = new this.ort.Tensor('float32', preprocess(rgba, w, h), [1, 3, SAM_SIZE, SAM_SIZE]);
    const out = await this.encoder.run({ [this.encoder.inputNames[0]]: input });
    if (this.embeds.size > 6) this.embeds.delete(this.embeds.keys().next().value!);
    this.embeds.set(key, out as Record<string, Tensor>);
  }

  /** Masque à partir de clics (1 = objet, 0 = fond), aux dimensions de l'image. */
  async segment(key: string, rgba: Uint8ClampedArray, w: number, h: number, points: SamPoint[]): Promise<Mask> {
    if (!points.length) throw new Error('Cliquez au moins un point sur la forme.');
    await this.encode(key, rgba, w, h);
    const emb = this.embeds.get(key)!;
    const { coords, labels } = toModelCoords(points, w, h);
    const T = this.ort.Tensor;
    const feeds: Record<string, Tensor> = {};
    for (const name of this.decoder.inputNames) {
      if (emb[name]) feeds[name] = emb[name];
      else if (name === 'point_coords') feeds[name] = new T('float32', coords, [1, points.length, 2]);
      else if (name === 'point_labels') feeds[name] = new T('float32', labels, [1, points.length]);
      else if (name === 'mask_input') feeds[name] = new T('float32', new Float32Array(256 * 256), [1, 1, 256, 256]);
      else if (name === 'has_mask_input') feeds[name] = new T('float32', new Float32Array([0]), [1]);
      else if (name === 'orig_im_size') feeds[name] = new T('int32', new Int32Array([h, w]), [2]);
      else throw new Error(`Entrée de modèle inconnue : ${name}`);
    }
    const out = await this.decoder.run(feeds);
    const masks = (out.masks ?? out[this.decoder.outputNames[0]]) as Tensor;
    const scores = (out.iou_predictions ?? out.scores ?? out[this.decoder.outputNames[1]]) as Tensor | undefined;
    const [, n, lh, lw] = masks.dims as number[];
    const i = scores ? bestMaskIndex(scores.data as Float32Array) : 0;
    return logitsToMask(masks.data as Float32Array, lw, lh, w, h, Math.min(i, n - 1) * lw * lh);
  }
}

let engine: SamEngine | null = null;
export function getSam(): SamEngine | null {
  return engine;
}
export function setSam(e: SamEngine | null) {
  engine = e;
}
