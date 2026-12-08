import { describe, expect, it } from 'vitest';
import { applyInterp } from './interpolate';
import { apply } from './math2d';
import { buildMesh, skinVertices, suggestMeshBones } from './mesh';
import { computePose, springOffsets } from './rig';
import { emptyTracks, newProject, type Project } from './types';

describe('courbes cartoon', () => {
  it('toutes partent de 0 et arrivent à 1', () => {
    for (const k of ['ease', 'ease-in', 'ease-out', 'anticipation', 'overshoot', 'anticipation-overshoot', 'bounce', 'elastic', 'linear'] as const) {
      expect(applyInterp(k, 0)).toBeCloseTo(0, 5);
      expect(applyInterp(k, 1)).toBeCloseTo(1, 5);
    }
  });
  it("l'anticipation recule d'abord", () => expect(applyInterp('anticipation', 0.2)).toBeLessThan(0));
  it('le dépassement va au-delà de la cible', () => expect(applyInterp('overshoot', 0.6)).toBeGreaterThan(1));
});

function chain(): Project {
  const p = newProject({ durationFrames: 60, fps: 24 });
  p.bones = [
    { id: 'a', name: 'a', parentId: null, headX: 0, headY: 0, tailX: 100, tailY: 0 },
    { id: 'b', name: 'b', parentId: 'a', headX: 100, headY: 0, tailX: 200, tailY: 0 },
  ];
  return p;
}

describe('squash & stretch', () => {
  it("étirer l'os allonge son extrémité et déplace l'enfant", () => {
    const p = chain();
    p.tracks.a = { ...emptyTracks(), scaleX: [{ frame: 0, value: 1.5, interp: 'linear' }] };
    const pose = computePose(p, 0);
    expect(apply(pose.get('a')!, 100, 0)[0]).toBeCloseTo(150);
    expect(apply(pose.get('b')!, 0, 0)[0]).toBeCloseTo(150);
  });
  it('une piste vide garde une échelle de 1', () => {
    const pose = computePose(chain(), 0);
    expect(apply(pose.get('a')!, 0, 10)[1]).toBeCloseTo(10);
  });
});

describe('mouvement secondaire', () => {
  it("l'os ressort traîne derrière son parent puis se stabilise", () => {
    const p = chain();
    p.bones[1].spring = { stiffness: 0.3, damping: 0.3 };
    // le parent tourne brusquement de 90° entre les images 0 et 5 puis s'arrête
    p.tracks.a = { ...emptyTracks(), rotation: [{ frame: 0, value: 0, interp: 'linear' }, { frame: 5, value: 90, interp: 'linear' }] };
    const off = springOffsets(p).get('b')!;
    expect(off[0]).toBeCloseTo(0);
    expect(off[4]).toBeLessThan(-5); // retard pendant le mouvement
    expect(Math.abs(off[59])).toBeLessThan(1); // retour au calme
    const overshoot = Math.max(...Array.from(off.slice(5, 40)));
    expect(overshoot).toBeGreaterThan(1); // rebond au-delà
  });
  it('est déterministe et mis en cache', () => {
    const p = chain();
    p.bones[1].spring = { stiffness: 0.5, damping: 0.5 };
    expect(springOffsets(p)).toBe(springOffsets(p));
  });
});

describe('maillage', () => {
  const p = chain();
  const mesh = buildMesh(200, 20, 0, -10, p.bones);
  it('au repos, les sommets ne bougent pas', () => {
    const w = skinVertices(mesh, 0, -10, p, computePose(p, null));
    for (let i = 0; i < w.length; i++) expect(w[i]).toBeCloseTo(mesh.verts[i] + (i % 2 ? -10 : 0), 3);
  });
  it("plier l'enfant courbe le bout sans toucher la base", () => {
    p.tracks.b = { ...emptyTracks(), rotation: [{ frame: 0, value: 90, interp: 'linear' }] };
    const w = skinVertices(mesh, 0, -10, p, computePose(p, 0));
    const nv = w.length / 2;
    let tipY = -Infinity;
    for (let v = 0; v < nv; v++) {
      if (mesh.verts[v * 2] === 0) expect(Math.abs(w[v * 2])).toBeLessThan(1); // base quasi fixe
      if (mesh.verts[v * 2] === 200) tipY = Math.max(tipY, w[v * 2 + 1]);
    }
    expect(tipY).toBeGreaterThan(80); // l'extrémité est descendue
  });
  it('propose les os qui passent sur le dessin', () => {
    const q = chain();
    const layer = { id: 'L', name: 'L', assetId: 'x', x: 0, y: -10, boneId: 'a', visible: true };
    expect(suggestMeshBones(q, layer, (x) => (x < 120 ? 255 : 0))).toEqual(['a']);
    expect(suggestMeshBones(q, layer, () => 255).sort()).toEqual(['a', 'b']);
    // si une autre pièce est déjà liée à l'os b, il n'est pas proposé
    q.layers = [{ id: 'M', name: 'M', assetId: 'y', x: 0, y: 0, boneId: 'b', visible: true }];
    expect(suggestMeshBones(q, layer, () => 255)).toEqual(['a']);
  });
});
