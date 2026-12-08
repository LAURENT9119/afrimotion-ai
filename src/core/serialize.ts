import { CAMERA_PROPS, emptyCamera } from './camera';
import type { Effect, EffectKind } from './effects';
import { INTERPS, PROJECT_FORMAT_VERSION, TRACK_PROPS, emptyTracks, type Keyframe, type Project, type SpringSettings } from './types';

export class ProjectFormatError extends Error {}

const DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_DIM = 8192;

const COLOR_RE = /^#[0-9a-f]{6}$/i;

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
      ...(l.parallax !== undefined ? { parallax: num(l.parallax, `layers[${i}].parallax`, 0, 10) } : {}),
      ...(l.look && typeof l.look === 'object'
        ? {
            look: {
              tint: COLOR_RE.test(l.look.tint) ? l.look.tint : '#ffb070',
              tintAmount: num(l.look.tintAmount ?? 0, `layers[${i}].look.tintAmount`, 0, 1),
              rimColor: COLOR_RE.test(l.look.rimColor) ? l.look.rimColor : '#ffd28a',
              rimWidth: num(l.look.rimWidth ?? 0, `layers[${i}].look.rimWidth`, 0, 100),
              rimAngle: num(l.look.rimAngle ?? -30, `layers[${i}].look.rimAngle`, -360, 360),
              shadow: num(l.look.shadow ?? 0, `layers[${i}].look.shadow`, 0, 1),
              shadowGround: num(l.look.shadowGround ?? 0, `layers[${i}].look.shadowGround`),
              shadowLength: num(l.look.shadowLength ?? 0.35, `layers[${i}].look.shadowLength`, 0, 5),
              shadowSkew: num(l.look.shadowSkew ?? 0, `layers[${i}].look.shadowSkew`, -10, 10),
              shadowBlur: num(l.look.shadowBlur ?? 6, `layers[${i}].look.shadowBlur`, 0, 200),
              ...(COLOR_RE.test(l.look.toneDark) && COLOR_RE.test(l.look.toneLight)
                ? { toneDark: l.look.toneDark, toneLight: l.look.toneLight, toneAmount: num(l.look.toneAmount ?? 1, `layers[${i}].look.toneAmount`, 0, 1) }
                : {}),
            },
          }
        : {}),
      ...(l.from !== undefined ? { from: Math.round(num(l.from, `layers[${i}].from`, 0, 1e6)) } : {}),
      ...(l.fade !== undefined ? { fade: Math.round(num(l.fade, `layers[${i}].fade`, 0, 1000)) } : {}),
      ...(l.to !== undefined ? { to: Math.round(num(l.to, `layers[${i}].to`, 0, 1e6)) } : {}),
    });
  }

  const KINDS: EffectKind[] = ['rain', 'dust', 'explosion', 'water', 'wind'];
  project.effects = (Array.isArray(raw.effects) ? raw.effects : []).map((e: any, i: number): Effect => {
    if (!KINDS.includes(e?.kind)) throw new ProjectFormatError(`Effet ${i + 1} inconnu.`);
    return {
      id: str(e.id, `effects[${i}].id`, 100),
      name: str(e.name ?? e.kind, `effects[${i}].name`),
      kind: e.kind,
      x: num(e.x, `effects[${i}].x`),
      y: num(e.y, `effects[${i}].y`),
      width: num(e.width ?? 0, `effects[${i}].width`, 0),
      height: num(e.height ?? 0, `effects[${i}].height`, 0),
      start: Math.round(num(e.start, `effects[${i}].start`, 0, 1e6)),
      end: Math.round(num(e.end, `effects[${i}].end`, 0, 1e6)),
      front: e.front !== false,
      seed: Math.round(num(e.seed ?? 1, `effects[${i}].seed`, 0, 1e9)),
      intensity: num(e.intensity ?? 0.5, `effects[${i}].intensity`, 0, 1),
      angle: num(e.angle ?? 0, `effects[${i}].angle`, -360, 360),
      scale: num(e.scale ?? 0.5, `effects[${i}].scale`, 0, 1),
      color: typeof e.color === 'string' && COLOR_RE.test(e.color) ? e.color : '#ffffff',
    };
  });
  const layerIds = new Set(project.layers.map((l) => l.id));
  project.poses = (Array.isArray(raw.poses) ? raw.poses : []).map((p: any, i: number) => {
    const bones: Record<string, Partial<Record<(typeof TRACK_PROPS)[number], number>>> = {};
    for (const [bid, vals] of Object.entries<any>(p?.bones ?? {})) {
      if (!boneIds.has(bid)) continue;
      bones[bid] = {};
      for (const prop of TRACK_PROPS) if (vals?.[prop] !== undefined) bones[bid][prop] = num(vals[prop], `poses[${i}].${prop}`);
    }
    const drawings: Record<string, number> = {};
    for (const [lid, v] of Object.entries<any>(p?.drawings ?? {})) if (layerIds.has(lid)) drawings[lid] = Math.max(0, Math.round(num(v, `poses[${i}].drawings`, 0, 1000)));
    return { id: str(p.id, `poses[${i}].id`, 100), name: str(p.name ?? `Pose ${i + 1}`, `poses[${i}].name`), bones, drawings };
  });

  if (raw.camera && typeof raw.camera === 'object') {
    const cam = emptyCamera();
    for (const prop of CAMERA_PROPS) cam[prop] = keys(raw.camera[prop], `camera.${prop}`);
    project.camera = cam;
  }

  if (raw.audio) {
    const a = raw.audio;
    const dataUrl = str(a.dataUrl, 'audio.dataUrl', 200_000_000);
    if (!/^data:audio\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i.test(dataUrl)) throw new ProjectFormatError('Piste audio invalide.');
    project.audio = {
      name: str(a.name ?? 'Son', 'audio.name'),
      dataUrl,
      offsetFrame: Math.round(num(a.offsetFrame ?? 0, 'audio.offsetFrame', -1e6, 1e6)),
      duration: num(a.duration ?? 0, 'audio.duration', 0, 1e6),
    };
  } else project.audio = null;

  for (const [id, t] of Object.entries<any>(raw.tracks ?? {})) {
    if (!boneIds.has(id)) continue;
    const tr = emptyTracks();
    for (const prop of TRACK_PROPS) tr[prop] = keys(t?.[prop], `tracks.${id}.${prop}`);
    project.tracks[id] = tr;
  }
  return project;
}
