import { zipSync } from 'fflate';
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { ensureImages } from '../core/images';
import { renderScene } from '../core/render';
import type { Project } from '../core/types';

export type Progress = (done: number, total: number) => void;

function frameCanvas(project: Project) {
  const canvas = document.createElement('canvas');
  // H.264 exige des dimensions paires
  canvas.width = project.settings.width;
  canvas.height = project.settings.height;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function safeName(name: string) {
  return name.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 60) || 'projet';
}

/** Séquence PNG sans perte, dans une archive ZIP. */
export async function exportPngSequence(project: Project, onProgress?: Progress): Promise<Blob> {
  await ensureImages(Object.values(project.assets));
  const { canvas, ctx } = frameCanvas(project);
  const files: Record<string, Uint8Array> = {};
  const total = project.settings.durationFrames;
  for (let f = 0; f < total; f++) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    renderScene(ctx, project, { frame: f, motionBlur: true });
    const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Rendu PNG impossible'))), 'image/png'));
    files[`${safeName(project.settings.name)}_${String(f).padStart(4, '0')}.png`] = new Uint8Array(await blob.arrayBuffer());
    onProgress?.(f + 1, total);
  }
  return new Blob([zipSync(files, { level: 0 }) as BlobPart], { type: 'application/zip' });
}

export function mp4Supported(): boolean {
  return typeof window !== 'undefined' && 'VideoEncoder' in window;
}

/** Vidéo MP4 H.264 via WebCodecs (Chrome, Edge, et la WebView2 de Tauri sous Windows). */
export async function exportMp4(project: Project, onProgress?: Progress): Promise<Blob> {
  if (!mp4Supported()) throw new Error("L'export MP4 n'est pas disponible dans ce navigateur. Utilisez Chrome ou Edge, ou exportez en PNG.");
  await ensureImages(Object.values(project.assets));
  const width = project.settings.width & ~1;
  const height = project.settings.height & ~1;
  const fps = project.settings.fps;
  const { canvas, ctx } = frameCanvas(project);
  canvas.width = width;
  canvas.height = height;

  const codecs = ['avc1.640028', 'avc1.4d0028', 'avc1.42001f'];
  let codec: string | null = null;
  for (const c of codecs) {
    const s = await VideoEncoder.isConfigSupported({ codec: c, width, height, bitrate: 8_000_000, framerate: fps });
    if (s.supported) {
      codec = c;
      break;
    }
  }
  if (!codec) throw new Error(`Encodage H.264 non pris en charge pour ${width}×${height}.`);

  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width, height, frameRate: fps }, fastStart: 'in-memory' });
  let encodeError: unknown = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => (encodeError = e),
  });
  encoder.configure({ codec, width, height, bitrate: 8_000_000, framerate: fps });

  const total = project.settings.durationFrames;
  const frameDur = 1_000_000 / fps;
  for (let f = 0; f < total; f++) {
    if (encodeError) break;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height); // pas de transparence en H.264
    renderScene(ctx, project, { frame: f, motionBlur: true });
    const vf = new VideoFrame(canvas, { timestamp: Math.round(f * frameDur), duration: Math.round(frameDur) });
    encoder.encode(vf, { keyFrame: f % (fps * 2) === 0 });
    vf.close();
    if (encoder.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 0));
    onProgress?.(f + 1, total);
  }
  await encoder.flush();
  encoder.close();
  if (encodeError) throw encodeError;
  muxer.finalize();
  return new Blob([muxer.target.buffer], { type: 'video/mp4' });
}
