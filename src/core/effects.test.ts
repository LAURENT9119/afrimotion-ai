import { beforeEach, describe, expect, it } from 'vitest';
import { defaultEffect, effectActive, rand, waterSurface, windAt } from './effects';
import { parseProject, serializeProject } from './serialize';
import { springOffsets } from './rig';
import { useEditor } from './store';
import { emptyTracks, newProject } from './types';

describe('effets', () => {
  it('hasard déterministe et dans [0,1)', () => {
    expect(rand(1, 2, 3)).toBe(rand(1, 2, 3));
    for (let i = 0; i < 200; i++) {
      const r = rand(42, i, 7);
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThan(1);
    }
  });
  it('un effet ponctuel ne dure que sa plage', () => {
    const p = newProject({ durationFrames: 100 });
    const e = defaultEffect('explosion', 'x', p, 10);
    expect(effectActive(e, 9)).toBe(false);
    expect(effectActive(e, 10)).toBe(true);
    expect(effectActive(e, e.end + 1)).toBe(false);
  });
  it("l'eau ondule dans le temps autour de sa ligne", () => {
    const e = defaultEffect('water', 'w', newProject(), 0);
    const a = waterSurface(e, 300, 0);
    const b = waterSurface(e, 300, 0.5);
    expect(a).not.toBeCloseTo(b, 3);
    expect(Math.abs(a - e.y)).toBeLessThan(40);
  });
  it('les effets passent par le format de projet', () => {
    const p = newProject();
    p.effects = [defaultEffect('rain', 'r', p, 0), defaultEffect('dust', 'd', p, 5)];
    const back = parseProject(serializeProject(p));
    expect(back.effects).toEqual(p.effects);
  });
});

describe('vent', () => {
  it('nul sans effet vent, orienté sinon', () => {
    const p = newProject();
    expect(windAt(p, 10)).toEqual({ fx: 0, fy: 0 });
    p.effects = [{ ...defaultEffect('wind', 'v', p, 0), intensity: 1, angle: 0, seed: 7 }];
    const w = windAt(p, 30);
    expect(w.fx).toBeGreaterThan(0.2);
    expect(Math.abs(w.fy)).toBeLessThan(1e-9);
  });
  it('fait flotter un os ressort dans sa direction', () => {
    const p = newProject({ durationFrames: 72 });
    p.bones = [
      { id: 'a', name: 'a', parentId: null, headX: 0, headY: 0, tailX: 0, tailY: 10 },
      { id: 'b', name: 'b', parentId: 'a', headX: 0, headY: 10, tailX: 0, tailY: 60, spring: { stiffness: 0.4, damping: 0.5 } },
    ];
    const calm = springOffsets(p).get('b')!;
    expect(Math.abs(calm[60])).toBeLessThan(0.01);
    const q = { ...p, effects: [{ ...defaultEffect('wind', 'v', p, 0), intensity: 1, angle: 0 }] };
    const windy = springOffsets(q).get('b')!;
    // l'os pend vers le bas (90°) ; un vent vers la droite le relève vers 0° : rotation négative
    expect(windy[60]).toBeLessThan(-10);
  });
});

describe('expressions', () => {
  beforeEach(() => useEditor.getState().resetProject());
  it('enregistre la pose du visage et la réapplique ailleurs', () => {
    const s = useEditor.getState();
    const head = s.addBone({ parentId: null, headX: 0, headY: 0, tailX: 0, tailY: -50 });
    const brow = useEditor.getState().addBone({ parentId: head, headX: -10, headY: -30, tailX: 10, tailY: -30 });
    useEditor.getState().setBoneKey(brow, 'ty', -6);
    useEditor.getState().setBoneKey(head, 'rotation', 20);
    useEditor.getState().savePose('Surprise', head);
    const pose = useEditor.getState().project.poses![0];
    expect(pose.bones[brow]).toMatchObject({ ty: -6 });
    expect(pose.bones[head]).toEqual({}); // la tête elle-même ne bouge pas
    useEditor.getState().setFrame(20);
    useEditor.getState().applyPose(pose.id);
    const t = useEditor.getState().project.tracks[brow];
    expect(t.ty.find((k) => k.frame === 20)?.value).toBe(-6);
    expect(useEditor.getState().project.tracks[head].rotation.some((k) => k.frame === 20)).toBe(false);
  });
});

void emptyTracks;
