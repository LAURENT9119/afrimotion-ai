import { apply, invert, multiply, type Mat } from './math2d';
import { boneLength, restWorld } from './rig';
import type { Bone, Layer, Project } from './types';

/**
 * Déformation par maillage (skinning linéaire) : l'image est découpée en une grille
 * de triangles ; chaque sommet suit un mélange pondéré des os proches. Les membres
 * plient en souplesse au lieu de pivoter comme du carton.
 */

export interface Mesh {
  /** Sommets en coordonnées locales de l'image (repos). */
  verts: Float32Array;
  tris: Uint32Array;
  /** Pour chaque sommet : jusqu'à 3 influences (index d'os dans `bones`, poids). */
  boneIdx: Int16Array;
  weights: Float32Array;
  bones: string[];
}

export type AlphaSampler = (x: number, y: number) => number;

export const MAX_INFLUENCES = 3;

export function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * Construit la grille et les poids automatiques.
 * Poids ∝ 1/(distance à l'os)^4 : près d'une articulation, les deux os se partagent
 * les sommets, ce qui produit une courbure douce.
 */
export function buildMesh(width: number, height: number, layerX: number, layerY: number, bones: Bone[], alpha?: AlphaSampler): Mesh {
  const cols = Math.max(2, Math.min(48, Math.round(width / 16)));
  const rows = Math.max(2, Math.min(48, Math.round(height / 16)));
  const cw = width / cols;
  const ch = height / rows;
  const verts = new Float32Array((cols + 1) * (rows + 1) * 2);
  for (let r = 0; r <= rows; r++)
    for (let c = 0; c <= cols; c++) {
      const i = (r * (cols + 1) + c) * 2;
      verts[i] = c * cw;
      verts[i + 1] = r * ch;
    }

  // ignore les cellules entièrement transparentes
  const tris: number[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      if (alpha && !cellHasInk(alpha, c * cw, r * ch, cw, ch)) continue;
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = a + cols + 1;
      const e = d + 1;
      tris.push(a, b, e, a, e, d);
    }

  const nv = verts.length / 2;
  const boneIdx = new Int16Array(nv * MAX_INFLUENCES).fill(-1);
  const weights = new Float32Array(nv * MAX_INFLUENCES);
  for (let v = 0; v < nv; v++) {
    const wx = verts[v * 2] + layerX;
    const wy = verts[v * 2 + 1] + layerY;
    const cand = bones.map((b, i) => {
      const d = distToSegment(wx, wy, b.headX, b.headY, b.tailX, b.tailY);
      const scale = Math.max(4, boneLength(b) * 0.15);
      return { i, w: 1 / Math.pow(1 + d / scale, 4) };
    });
    cand.sort((p, q) => q.w - p.w);
    const top = cand.slice(0, MAX_INFLUENCES);
    const sum = top.reduce((s, x) => s + x.w, 0) || 1;
    top.forEach((x, k) => {
      boneIdx[v * MAX_INFLUENCES + k] = x.i;
      weights[v * MAX_INFLUENCES + k] = x.w / sum;
    });
  }
  return { verts, tris: new Uint32Array(tris), boneIdx, weights, bones: bones.map((b) => b.id) };
}

function cellHasInk(alpha: AlphaSampler, x: number, y: number, w: number, h: number) {
  const n = 4;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) if (alpha(x + (w * i) / n, y + (h * j) / n) > 8) return true;
  return false;
}

/** Positions monde des sommets pour une pose donnée. */
export function skinVertices(mesh: Mesh, layerX: number, layerY: number, project: Project, pose: Map<string, Mat>): Float32Array {
  const deltas: (Mat | null)[] = mesh.bones.map((id) => {
    const bone = project.bones.find((b) => b.id === id);
    const m = pose.get(id);
    return bone && m ? multiply(m, invert(restWorld(bone))) : null;
  });
  const out = new Float32Array(mesh.verts.length);
  const nv = mesh.verts.length / 2;
  for (let v = 0; v < nv; v++) {
    const rx = mesh.verts[v * 2] + layerX;
    const ry = mesh.verts[v * 2 + 1] + layerY;
    let x = 0;
    let y = 0;
    let wsum = 0;
    for (let k = 0; k < MAX_INFLUENCES; k++) {
      const bi = mesh.boneIdx[v * MAX_INFLUENCES + k];
      const d = bi >= 0 ? deltas[bi] : null;
      if (!d) continue;
      const w = mesh.weights[v * MAX_INFLUENCES + k];
      const [px, py] = apply(d, rx, ry);
      x += w * px;
      y += w * py;
      wsum += w;
    }
    out[v * 2] = wsum ? x / wsum : rx;
    out[v * 2 + 1] = wsum ? y / wsum : ry;
  }
  return out;
}

/** Os proposés pour déformer un calque : l'os lié + ses voisins qui passent sur le dessin. */
export function suggestMeshBones(project: Project, layer: Layer, alpha: AlphaSampler): string[] {
  if (!layer.boneId) return [];
  const bound = project.bones.find((b) => b.id === layer.boneId);
  if (!bound) return [];
  const result = new Set([bound.id]);
  const onInk = (b: Bone) => {
    let hits = 0;
    for (let t = 0.25; t <= 0.76; t += 0.25) {
      const x = b.headX + (b.tailX - b.headX) * t - layer.x;
      const y = b.headY + (b.tailY - b.headY) * t - layer.y;
      if (alpha(x, y) > 8) hits++;
    }
    return hits >= 2;
  };
  const near = new Set<string>();
  if (bound.parentId) near.add(bound.parentId);
  const addChildren = (id: string, depth: number) => {
    for (const b of project.bones)
      if (b.parentId === id) {
        near.add(b.id);
        if (depth > 0) addChildren(b.id, depth - 1);
      }
  };
  addChildren(bound.id, 2);
  // un os qui porte déjà une autre pièce appartient à cette pièce (ex. bras, foulard)
  const ownedElsewhere = new Set(project.layers.filter((l) => l.id !== layer.id && l.boneId).map((l) => l.boneId!));
  for (const id of near) {
    if (ownedElsewhere.has(id)) continue;
    const b = project.bones.find((x) => x.id === id);
    if (b && onInk(b)) result.add(id);
  }
  return [...result];
}
