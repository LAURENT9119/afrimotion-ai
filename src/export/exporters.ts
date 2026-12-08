import { zipSync } from 'fflate';
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { decodeAudio } from '../core/audio';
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
    renderScene(ctx, project, { frame: f, motionBlur: true, camera: true });
    const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Rendu PNG impossible'))), 'image/png'));
    files[`${safeName(project.settings.name)}_${String(f).padStart(4, '0')}.png`] = new Uint8Array(await blob.arrayBuffer());
    onProgress?.(f + 1, total);
  }
  return new Blob([zipSync(files, { level: 0 }) as BlobPart], { type: 'application/zip' });
}

/** Rééchantillonne (ex. 22 kHz -> 48 kHz pour Opus). */
async function resample(buf: AudioBuffer, rate: number): Promise<AudioBuffer> {
  const off = new OfflineAudioContext(buf.numberOfChannels, Math.ceil(buf.duration * rate), rate);
  const src = off.createBufferSource();
  src.buffer = buf;
  src.connect(off.destination);
  src.start();
  return off.startRendering();
}

/** Encode la piste son, décalée et coupée à la durée du film. */
async function encodeAudio(muxer: Muxer<ArrayBufferTarget>, buf: AudioBuffer, cfg: AudioEncoderConfig, offsetSec: number, filmSec: number) {
  let err: unknown = null;
  const enc = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: (e) => (err = e) });
  enc.configure(cfg);
  const sr = buf.sampleRate;
  const ch = cfg.numberOfChannels;
  // silence avant le début du son, puis le son, jusqu'à la fin du film
  const total = Math.round(filmSec * sr);
  const startSample = Math.round(offsetSec * sr);
  const BLOCK = 4096;
  for (let pos = 0; pos < total && !err; pos += BLOCK) {
    const n = Math.min(BLOCK, total - pos);
    const planar = new Float32Array(n * ch);
    for (let c = 0; c < ch; c++) {
      const src = buf.getChannelData(Math.min(c, buf.numberOfChannels - 1));
      for (let i = 0; i < n; i++) {
        const si = pos + i - startSample;
        planar[c * n + i] = si >= 0 && si < src.length ? src[si] : 0;
      }
    }
    const data = new AudioData({ format: 'f32-planar', sampleRate: sr, numberOfFrames: n, numberOfChannels: ch, timestamp: Math.round((pos / sr) * 1e6), data: planar });
    enc.encode(data);
    data.close();
    if (enc.encodeQueueSize > 16) await new Promise((r) => setTimeout(r, 0));
  }
  await enc.flush();
  enc.close();
  if (err) throw err;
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

  // son : AAC si le navigateur sait l'encoder, sinon vidéo muette (signalé)
  const audio = project.audio ? await decodeAudio(project.audio.dataUrl).catch(() => null) : null;
  let audioCfg: AudioEncoderConfig | null = null;
  let audioCodec: 'aac' | 'opus' = 'aac';
  if (audio && 'AudioEncoder' in window) {
    const ch = Math.min(2, audio.numberOfChannels);
    // AAC (Windows, macOS) puis Opus (partout, 48 kHz)
    const candidates: [AudioEncoderConfig, 'aac' | 'opus'][] = [
      [{ codec: 'mp4a.40.2', sampleRate: audio.sampleRate, numberOfChannels: ch, bitrate: 128_000 }, 'aac'],
      [{ codec: 'opus', sampleRate: 48000, numberOfChannels: ch, bitrate: 128_000 }, 'opus'],
    ];
    for (const [cfg, kind] of candidates) {
      if ((await AudioEncoder.isConfigSupported(cfg)).supported) {
        audioCfg = cfg;
        audioCodec = kind;
        break;
      }
    }
  }
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width, height, frameRate: fps },
    ...(audioCfg ? { audio: { codec: audioCodec, sampleRate: audioCfg.sampleRate, numberOfChannels: audioCfg.numberOfChannels } } : {}),
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });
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
    renderScene(ctx, project, { frame: f, motionBlur: true, camera: true });
    const vf = new VideoFrame(canvas, { timestamp: Math.round(f * frameDur), duration: Math.round(frameDur) });
    encoder.encode(vf, { keyFrame: f % (fps * 2) === 0 });
    vf.close();
    if (encoder.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 0));
    onProgress?.(f + 1, total);
  }
  await encoder.flush();
  encoder.close();
  if (encodeError) throw encodeError;
  if (audio && audioCfg && project.audio) await encodeAudio(muxer, audio.sampleRate === audioCfg.sampleRate ? audio : await resample(audio, audioCfg.sampleRate), audioCfg, project.audio.offsetFrame / fps, total / fps);
  muxer.finalize();
  return new Blob([muxer.target.buffer], { type: 'video/mp4' });
}
