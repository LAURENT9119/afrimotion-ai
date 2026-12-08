import { evaluateTrack } from './interpolate';
import { DEG, IDENTITY, invert, multiply, rotate, translate, type Mat } from './math2d';
import { windAt } from './effects';
import { TRACK_DEFAULT, type Bone, type Project, type TrackProp } from './types';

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
  /** Étirement le long de l'os (squash & stretch). */
  scaleX: number;
  /** Épaisseur perpendiculaire à l'os. */
  scaleY: number;
}

const REST_POSE: BonePose = { rotationDeg: 0, tx: 0, ty: 0, scaleX: 1, scaleY: 1 };

export function bonePoseAt(project: Project, boneId: string, frame: number): BonePose {
  const t = project.tracks[boneId];
  if (!t) return { ...REST_POSE };
  const v = (p: TrackProp) => evaluateTrack(t[p] ?? [], frame, TRACK_DEFAULT[p]);
  return { rotationDeg: v('rotation'), tx: v('tx'), ty: v('ty'), scaleX: v('scaleX'), scaleY: v('scaleY') };
}

function scale(sx: number, sy: number): Mat {
  return [sx, 0, 0, sy, 0, 0];
}

/**
 * Cinématique directe : transformations monde posées de chaque os.
 * posed(os) = posed(parent) * inv(rest(parent)) * T(tx,ty) * rest(os) * R(rotation) * S(scaleX, scaleY)
 * La translation s'exprime dans l'espace du parent (ou du projet pour une racine).
 * Si `frame` vaut null, renvoie la pose de repos.
 * `extraRotDeg` ajoute une rotation (utilisée par le mouvement secondaire).
 */
export function computePose(project: Project, frame: number | null, extraRotDeg?: Map<string, number>): Map<string, Mat> {
  const byId = new Map(project.bones.map((b) => [b.id, b]));
  const out = new Map<string, Mat>();
  const visiting = new Set<string>();
  const springs = frame === null || extraRotDeg ? null : springOffsets(project);

  const solve = (bone: Bone): Mat => {
    const cached = out.get(bone.id);
    if (cached) return cached;
    if (visiting.has(bone.id)) return restWorld(bone); // protection contre un cycle
    visiting.add(bone.id);
    const rest = restWorld(bone);
    const pose = frame === null ? REST_POSE : bonePoseAt(project, bone.id, frame);
    const extra = (extraRotDeg?.get(bone.id) ?? 0) + sampleSpring(springs?.get(bone.id), frame);
    const parent = bone.parentId ? byId.get(bone.parentId) : undefined;
    let parentDelta: Mat = IDENTITY;
    if (parent) parentDelta = multiply(solve(parent), invert(restWorld(parent)));
    const m = multiply(
      multiply(parentDelta, translate(pose.tx, pose.ty)),
      multiply(multiply(rest, rotate((pose.rotationDeg + extra) * DEG)), scale(pose.scaleX, pose.scaleY)),
    );
    out.set(bone.id, m);
    visiting.delete(bone.id);
    return m;
  };

  project.bones.forEach(solve);
  return out;
}

/** Valeur du ressort à une image éventuellement fractionnaire (flou de mouvement). */
function sampleSpring(arr: Float32Array | undefined, frame: number | null): number {
  if (!arr || frame === null || !arr.length) return 0;
  const f = Math.max(0, Math.min(arr.length - 1, frame));
  const i = Math.floor(f);
  const j = Math.min(arr.length - 1, i + 1);
  return arr[i] + (arr[j] - arr[i]) * (f - i);
}

// ---------------------------------------------------------------------------
// Mouvement secondaire (follow-through) : simulation ressort amorti, déterministe.

const springCache = new WeakMap<Project, Map<string, Float32Array>>();

function worldAngle(m: Mat): number {
  return Math.atan2(m[1], m[0]);
}

function wrap(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

/** Ordre parents avant enfants. */
function topoOrder(project: Project): Bone[] {
  const byId = new Map(project.bones.map((b) => [b.id, b]));
  const depth = (b: Bone) => {
    let d = 0;
    let cur: Bone | undefined = b;
    const seen = new Set<string>();
    while (cur?.parentId && !seen.has(cur.id) && d < 100) {
      seen.add(cur.id);
      cur = byId.get(cur.parentId);
      d++;
    }
    return d;
  };
  return [...project.bones].sort((a, b) => depth(a) - depth(b));
}

/**
 * Pour chaque os « ressort », décalage de rotation (degrés) à chaque image :
 * l'os vise sa pose animée mais garde son inertie, ce qui crée retard et rebond.
 * Le calcul part toujours de l'image 0 : même projet = même résultat.
 */
export function springOffsets(project: Project): Map<string, Float32Array> {
  const cached = springCache.get(project);
  if (cached) return cached;
  const result = new Map<string, Float32Array>();
  const springBones = topoOrder(project).filter((b) => b.spring);
  springCache.set(project, result);
  if (!springBones.length) return result;

  const n = project.settings.durationFrames;
  const dt = 1 / project.settings.fps;
  const SUB = 8;
  const h = dt / SUB;
  const state = new Map<string, { phi: number; v: number; lastTarget: number }>();
  const extra = new Map<string, number>();
  for (const b of springBones) result.set(b.id, new Float32Array(n));

  for (let f = 0; f < n; f++) {
    for (const b of springBones) {
      extra.set(b.id, 0);
      const base0 = worldAngle(computePose(project, f, extra).get(b.id)!);
      const s = state.get(b.id);
      // cible « dépliée » pour éviter les sauts de ±360°
      const base = s ? s.lastTarget + wrap(base0 - s.lastTarget) : base0;
      // le vent pousse l'os à s'aligner sur sa direction, avec un léger frémissement
      let target = base;
      const w = windAt(project, f);
      const ws = Math.hypot(w.fx, w.fy);
      if (ws > 0.001) {
        const wa = Math.atan2(w.fy, w.fx);
        target += Math.sin(wa - base) * Math.min(1.2, ws) * 0.9;
        target += Math.sin(f * 0.9 + b.headX * 0.01) * 0.06 * ws;
      }
      const st = s ?? { phi: base, v: 0, lastTarget: base };
      const k = 30 + 900 * Math.pow(b.spring!.stiffness, 2); // raideur (1/s²)
      const c = 2 * Math.sqrt(k) * (0.08 + 0.92 * b.spring!.damping); // amortissement
      for (let i = 0; i < SUB; i++) {
        const a = k * (target - st.phi) - c * st.v;
        st.v += a * h;
        st.phi += st.v * h;
      }
      st.lastTarget = base;
      state.set(b.id, st);
      const off = ((st.phi - base) * 180) / Math.PI;
      const clamped = Math.max(-170, Math.min(170, off));
      result.get(b.id)![f] = clamped;
      extra.set(b.id, clamped);
    }
  }
  return result;
}

// ---------------------------------------------------------------------------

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
