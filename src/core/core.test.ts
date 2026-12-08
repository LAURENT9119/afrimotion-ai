import { describe, expect, it } from 'vitest';
import { evaluateTrack, removeKey, setKey } from './interpolate';
import { apply } from './math2d';
import { computePose, layerTransform } from './rig';
import { ProjectFormatError, parseProject, serializeProject } from './serialize';
import { emptyTracks, newProject, type Project } from './types';

describe('interpolation', () => {
  const keys = [
    { frame: 0, value: 0, interp: 'linear' as const },
    { frame: 10, value: 100, interp: 'constant' as const },
    { frame: 20, value: 0, interp: 'ease' as const },
  ];
  it('linéaire entre deux clés', () => expect(evaluateTrack(keys, 5)).toBeCloseTo(50));
  it('constante garde la valeur', () => expect(evaluateTrack(keys, 15)).toBe(100));
  it('bornée avant et après', () => {
    expect(evaluateTrack(keys, -3)).toBe(0);
    expect(evaluateTrack(keys, 99)).toBe(0);
  });
  it('piste vide = valeur par défaut', () => expect(evaluateTrack([], 3, 7)).toBe(7));
  it('ease est symétrique et passe par le milieu', () => {
    const k = [
      { frame: 0, value: 0, interp: 'ease' as const },
      { frame: 10, value: 10, interp: 'ease' as const },
    ];
    expect(evaluateTrack(k, 5)).toBeCloseTo(5);
    expect(evaluateTrack(k, 2)).toBeLessThan(2);
  });
  it('setKey remplace et trie, removeKey supprime', () => {
    let k = setKey([], 10, 1);
    k = setKey(k, 0, 2);
    k = setKey(k, 10, 3);
    expect(k.map((x) => [x.frame, x.value])).toEqual([[0, 2], [10, 3]]);
    expect(removeKey(k, 0)).toHaveLength(1);
  });
});

function armProject(): Project {
  const p = newProject();
  p.settings.motionBlur = 0;
  p.effects = [];
  p.poses = [];
  p.audio = null;
  p.bones = [
    { id: 'upper', name: 'Bras', parentId: null, headX: 100, headY: 100, tailX: 200, tailY: 100, spring: null },
    { id: 'lower', name: 'Avant-bras', parentId: 'upper', headX: 200, headY: 100, tailX: 300, tailY: 100, spring: null },
  ];
  p.assets.a = { id: 'a', name: 'a', dataUrl: 'data:image/png;base64,AAAA', width: 10, height: 10, origin: 'import' };
  p.layers = [{ id: 'L', name: 'main', assetId: 'a', x: 290, y: 95, boneId: 'lower', visible: true, deform: 'rigid', meshBones: [], drawings: [], drawingKeys: [] }];
  p.tracks.upper = { ...emptyTracks(), rotation: [{ frame: 0, value: 0, interp: 'linear' }, { frame: 10, value: 90, interp: 'linear' }] };
  return p;
}

describe('rig (cinématique directe)', () => {
  it('au repos, la queue de l’avant-bras reste en place', () => {
    const pose = computePose(armProject(), null);
    const [x, y] = apply(pose.get('lower')!, 100, 0);
    expect(x).toBeCloseTo(300);
    expect(y).toBeCloseTo(100);
  });
  it('tourner le bras de 90° entraîne l’enfant et le calque lié', () => {
    const p = armProject();
    const pose = computePose(p, 10);
    const [x, y] = apply(pose.get('lower')!, 100, 0);
    expect(x).toBeCloseTo(100);
    expect(y).toBeCloseTo(300);
    const [lx, ly] = apply(layerTransform(p, 'L', pose), 0, 0);
    // coin du calque (290,95) tourné de 90° autour de (100,100)
    expect(lx).toBeCloseTo(105);
    expect(ly).toBeCloseTo(290);
  });
  it('à mi-chemin, rotation de 45°', () => {
    const pose = computePose(armProject(), 5);
    const [x, y] = apply(pose.get('upper')!, 100, 0);
    expect(x).toBeCloseTo(100 + 100 * Math.SQRT1_2);
    expect(y).toBeCloseTo(100 + 100 * Math.SQRT1_2);
  });
  it('un cycle de parents ne boucle pas', () => {
    const p = armProject();
    p.bones[0].parentId = 'lower';
    expect(() => computePose(p, 0)).not.toThrow();
  });
});

describe('format de projet', () => {
  it('aller-retour sans perte', () => {
    const p = armProject();
    expect(parseProject(serializeProject(p))).toEqual(p);
  });
  it('refuse un fichier étranger', () => {
    expect(() => parseProject('{"hello":1}')).toThrow(ProjectFormatError);
    expect(() => parseProject('pas du json')).toThrow(ProjectFormatError);
  });
  it('refuse une image qui n’est pas une data URL d’image', () => {
    const p = armProject();
    p.assets.a.dataUrl = 'javascript:alert(1)';
    expect(() => parseProject(serializeProject(p))).toThrow(ProjectFormatError);
  });
  it('refuse une version future', () => {
    const p = { ...armProject(), version: 99 };
    expect(() => parseProject(JSON.stringify(p))).toThrow(/Version/);
  });
  it('ignore les champs inconnus et les os orphelins', () => {
    const p: any = armProject();
    p.evil = '<script>';
    p.layers[0].boneId = 'inexistant';
    const out: any = parseProject(JSON.stringify(p));
    expect(out.evil).toBeUndefined();
    expect(out.layers[0].boneId).toBeNull();
  });
});
