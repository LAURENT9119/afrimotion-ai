import { INTERPS, PROJECT_FORMAT_VERSION, TRACK_PROPS, emptyTracks, type Keyframe, type Project, type SpringSettings } from './types';

export class ProjectFormatError extends Error {}

const DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_DIM = 8192;

function num(v: unknown, field: string, min = -1e7, max = 1e7): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) {
    throw new ProjectFormatError(`Champ invalide : ${field}`);
  }
  return v;
}

function str(v: unknown, field: string, maxLen = 200): string {
  if (typeof v !== 'string' || v.length > maxLen) throw new ProjectFormatError(`Champ invalide : ${field}`);
  return v;
}

function keys(v: unknown, field: string): Keyframe[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) throw new ProjectFormatError(`Champ invalide : ${field}`);
  return v
    .map((k, i) => ({
      frame: Math.round(num(k?.frame, `${field}[${i}].frame`, 0, 1e6)),
      value: num(k?.value, `${field}[${i}].value`),
      interp: (INTERPS.includes(k?.interp) ? k.interp : 'linear') as Keyframe['interp'],
    }))
    .sort((a, b) => a.frame - b.frame);
}

function spring(v: any, field: string): SpringSettings | null {
  if (!v) return null;
  return { stiffness: num(v.stiffness, `${field}.stiffness`, 0, 1), damping: num(v.damping, `${field}.damping`, 0, 1) };
}

export function serializeProject(p: Project): string {
  return JSON.stringify(p);
}

/**
 * Lit et valide un projet. Le fichier est traité comme une donnée non fiable :
 * seuls les champs connus sont copiés, les types et bornes sont vérifiés,
 * et les images doivent être des data URL PNG/JPEG/WebP.
 */
export function parseProject(text: string): Project {
  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ProjectFormatError("Le fichier n'est pas un projet AfriMotion lisible (JSON invalide).");
  }
  if (!raw || raw.format !== 'afrimotion') throw new ProjectFormatError("Ce fichier n'est pas un projet AfriMotion.");
  if (typeof raw.version !== 'number' || raw.version > PROJECT_FORMAT_VERSION) {
    throw new ProjectFormatError('Version de projet non prise en charge : mettez à jour le logiciel.');
  }
  const s = raw.settings ?? {};
  const project: Project = {
    format: 'afrimotion',
    version: PROJECT_FORMAT_VERSION,
    settings: {
      name: str(s.name ?? 'Projet', 'settings.name'),
      width: Math.round(num(s.width, 'settings.width', 16, MAX_DIM)),
      height: Math.round(num(s.height, 'settings.height', 16, MAX_DIM)),
      fps: num(s.fps, 'settings.fps', 1, 120),
      durationFrames: Math.round(num(s.durationFrames, 'settings.durationFrames', 1, 100000)),
      background: str(s.background ?? '#ffffff', 'settings.background', 40),
      motionBlur: s.motionBlur === undefined ? 0 : num(s.motionBlur, 'settings.motionBlur', 0, 1),
    },
    assets: {},
    layers: [],
    bones: [],
    tracks: {},
  };

  for (const [id, a] of Object.entries<any>(raw.assets ?? {})) {
    const dataUrl = str(a?.dataUrl, `assets.${id}.dataUrl`, 200_000_000);
    if (!DATA_URL_RE.test(dataUrl)) throw new ProjectFormatError(`Image invalide : ${id}`);
    project.assets[str(id, 'asset id', 100)] = {
      id,
      name: str(a.name ?? id, `assets.${id}.name`),
      dataUrl,
      width: Math.round(num(a.width, `assets.${id}.width`, 1, MAX_DIM)),
      height: Math.round(num(a.height, `assets.${id}.height`, 1, MAX_DIM)),
      origin: a.origin === 'derived' ? 'derived' : 'import',
    };
  }

  const boneIds = new Set<string>();
  for (const [i, b] of (Array.isArray(raw.bones) ? raw.bones : []).entries()) {
    const id = str(b?.id, `bones[${i}].id`, 100);
    boneIds.add(id);
    project.bones.push({
      id,
      name: str(b.name ?? id, `bones[${i}].name`),
      parentId: typeof b.parentId === 'string' ? b.parentId : null,
      headX: num(b.headX, `bones[${i}].headX`),
      headY: num(b.headY, `bones[${i}].headY`),
      tailX: num(b.tailX, `bones[${i}].tailX`),
      tailY: num(b.tailY, `bones[${i}].tailY`),
      spring: spring(b.spring, `bones[${i}].spring`),
    });
  }
  for (const b of project.bones) if (b.parentId && !boneIds.has(b.parentId)) b.parentId = null;

  for (const [i, l] of (Array.isArray(raw.layers) ? raw.layers : []).entries()) {
    const assetId = str(l?.assetId, `layers[${i}].assetId`, 100);
    if (!project.assets[assetId]) throw new ProjectFormatError(`Image manquante pour le calque ${i + 1}.`);
    project.layers.push({
      id: str(l.id, `layers[${i}].id`, 100),
      name: str(l.name ?? `Calque ${i + 1}`, `layers[${i}].name`),
      assetId,
      x: num(l.x, `layers[${i}].x`),
      y: num(l.y, `layers[${i}].y`),
      boneId: typeof l.boneId === 'string' && boneIds.has(l.boneId) ? l.boneId : null,
      visible: l.visible !== false,
      deform: l.deform === 'mesh' ? 'mesh' : 'rigid',
      drawings: Array.isArray(l.drawings) ? l.drawings.filter((id: unknown) => typeof id === 'string' && !!project.assets[id as string]) : [],
      drawingKeys: keys(l.drawingKeys, `layers[${i}].drawingKeys`).map((k) => ({ ...k, value: Math.max(0, Math.round(k.value)), interp: 'constant' as const })),
      meshBones: Array.isArray(l.meshBones) ? l.meshBones.filter((id: unknown) => typeof id === 'string' && boneIds.has(id)) : [],
    });
  }

  for (const [id, t] of Object.entries<any>(raw.tracks ?? {})) {
    if (!boneIds.has(id)) continue;
    const tr = emptyTracks();
    for (const prop of TRACK_PROPS) tr[prop] = keys(t?.[prop], `tracks.${id}.${prop}`);
    project.tracks[id] = tr;
  }
  return project;
}
