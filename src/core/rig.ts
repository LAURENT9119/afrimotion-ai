import { evaluateTrack } from './interpolate';
import { DEG, IDENTITY, invert, multiply, rotate, translate, type Mat } from './math2d';
import type { Bone, Project } from './types';

/** Transformation monde de l'os au repos : origine sur la tête, axe X vers la queue. */
export function restWorld(bone: Bone): Mat {
  const angle = Math.atan2(bone.tailY - bone.headY, bone.tailX - bone.headX);
  return multiply(translate(bone.headX, bone.headY), rotate(angle));
}

export function boneLength(bone: Bone): number {
  return Math.hypot(bone.tailX - bone.headX, bone.tailY - bone.headY);
}

export interface BonePose {
  rotationDeg: number;
  tx: number;
  ty: number;
}

export function bonePoseAt(project: Project, boneId: string, frame: number): BonePose {
  const t = project.tracks[boneId];
  if (!t) return { rotationDeg: 0, tx: 0, ty: 0 };
  return {
    rotationDeg: evaluateTrack(t.rotation, frame),
    tx: evaluateTrack(t.tx, frame),
    ty: evaluateTrack(t.ty, frame),
  };
}

/**
 * Cinématique directe : transformations monde posées de chaque os.
 * posed(os) = posed(parent) * inv(rest(parent)) * T(tx,ty) * rest(os) * R(rotation)
 * La translation s'exprime dans l'espace du parent (ou du projet pour une racine).
 * Si `frame` vaut null, renvoie la pose de repos.
 */
export function computePose(project: Project, frame: number | null): Map<string, Mat> {
  const byId = new Map(project.bones.map((b) => [b.id, b]));
  const out = new Map<string, Mat>();
  const visiting = new Set<string>();

  const solve = (bone: Bone): Mat => {
    const cached = out.get(bone.id);
    if (cached) return cached;
    if (visiting.has(bone.id)) return restWorld(bone); // protection contre un cycle
    visiting.add(bone.id);
    const rest = restWorld(bone);
    const pose = frame === null ? { rotationDeg: 0, tx: 0, ty: 0 } : bonePoseAt(project, bone.id, frame);
    const parent = bone.parentId ? byId.get(bone.parentId) : undefined;
    let parentDelta: Mat = IDENTITY;
    if (parent) parentDelta = multiply(solve(parent), invert(restWorld(parent)));
    const m = multiply(
      multiply(parentDelta, translate(pose.tx, pose.ty)),
      multiply(rest, rotate(pose.rotationDeg * DEG)),
    );
    out.set(bone.id, m);
    visiting.delete(bone.id);
    return m;
  };

  project.bones.forEach(solve);
  return out;
}

/** Transformation monde d'un calque à partir des poses d'os (calque rigide lié à un os). */
export function layerTransform(project: Project, layerId: string, pose: Map<string, Mat>): Mat {
  const layer = project.layers.find((l) => l.id === layerId);
  if (!layer) return IDENTITY;
  const base = translate(layer.x, layer.y);
  if (!layer.boneId) return base;
  const bone = project.bones.find((b) => b.id === layer.boneId);
  const posed = pose.get(layer.boneId);
  if (!bone || !posed) return base;
  return multiply(multiply(posed, invert(restWorld(bone))), base);
}

/** Descendants d'un os (pour éviter les cycles quand on change de parent). */
export function descendants(project: Project, boneId: string): Set<string> {
  const res = new Set<string>();
  let frontier = [boneId];
  while (frontier.length) {
    const next: string[] = [];
    for (const b of project.bones) {
      if (b.parentId && frontier.includes(b.parentId) && !res.has(b.id)) {
        res.add(b.id);
        next.push(b.id);
      }
    }
    frontier = next;
  }
  return res;
}
