import type { ProjectAudio } from './types';

/** Décodage, lecture et lecture d'échantillons de la piste audio du projet. */

let ctx: AudioContext | null = null;
const cache = new Map<string, Promise<AudioBuffer>>();

function audioContext() {
  ctx ??= new AudioContext();
  return ctx;
}

export function decodeAudio(dataUrl: string): Promise<AudioBuffer> {
  let p = cache.get(dataUrl);
  if (!p) {
    p = fetch(dataUrl)
      .then((r) => r.arrayBuffer())
      .then((buf) => audioContext().decodeAudioData(buf))
      .catch(() => {
        cache.delete(dataUrl);
        throw new Error('Fichier audio illisible ou format non pris en charge.');
      });
    cache.set(dataUrl, p);
  }
  return p;
}

/** Mélange mono (pour l'analyse de la voix). */
export function monoSamples(buf: AudioBuffer): Float32Array {
  const out = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) out[i] += d[i] / buf.numberOfChannels;
  }
  return out;
}

let current: AudioBufferSourceNode | null = null;

/** Joue la piste à partir de l'image donnée ; renvoie une fonction d'arrêt. */
export async function playFrom(audio: ProjectAudio, frame: number, fps: number): Promise<() => void> {
  stopAudio();
  const buf = await decodeAudio(audio.dataUrl);
  const ac = audioContext();
  if (ac.state === 'suspended') await ac.resume();
  const startSec = frame / fps - audio.offsetFrame / fps;
  const src = ac.createBufferSource();
  src.buffer = buf;
  src.connect(ac.destination);
  if (startSec >= 0) {
    if (startSec < buf.duration) src.start(0, startSec);
  } else {
    src.start(ac.currentTime - startSec);
  }
  current = src;
  return () => stopAudio();
}

export function stopAudio() {
  try {
    current?.stop();
  } catch {
    /* déjà arrêtée */
  }
  current = null;
}

const AUDIO_TYPES = ['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/mpeg', 'audio/mp3', 'audio/ogg', 'audio/flac', 'audio/x-flac', 'audio/webm', 'audio/mp4', 'audio/aac', 'audio/x-m4a'];

export function isAudioFile(f: File) {
  return AUDIO_TYPES.includes(f.type) || /\.(wav|mp3|ogg|flac|m4a|aac)$/i.test(f.name);
}

export async function readAudioFile(file: File): Promise<ProjectAudio> {
  if (file.size > 100 * 1024 * 1024) throw new Error('Fichier audio trop volumineux (100 Mo maximum).');
  const raw = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Lecture du fichier audio impossible.'));
    r.readAsDataURL(file);
  });
  // type MIME normalisé d'après l'extension si le navigateur ne le donne pas
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const mime = file.type && AUDIO_TYPES.includes(file.type) ? file.type : ({ wav: 'audio/wav', mp3: 'audio/mpeg', ogg: 'audio/ogg', flac: 'audio/flac', m4a: 'audio/mp4', aac: 'audio/aac' } as Record<string, string>)[ext];
  if (!mime) throw new Error('Format audio non pris en charge (WAV, MP3, OGG, FLAC, M4A).');
  const dataUrl = `data:${mime};base64,${raw.slice(raw.indexOf(',') + 1)}`;
  const buf = await decodeAudio(dataUrl);
  return { name: file.name.slice(0, 120), dataUrl, offsetFrame: 0, duration: buf.duration };
}
