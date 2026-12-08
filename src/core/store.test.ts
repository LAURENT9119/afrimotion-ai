import { beforeEach, describe, expect, it } from 'vitest';
import { useEditor } from './store';
import type { Asset } from './types';

const asset: Asset = { id: 'a1', name: 'perso.png', dataUrl: 'data:image/png;base64,AA', width: 100, height: 200, origin: 'import' };

describe('store', () => {
  beforeEach(() => useEditor.getState().resetProject());

  it('importe une image en calque centré', () => {
    useEditor.getState().addImageLayers([asset]);
    const { project, selectedLayerId } = useEditor.getState();
    expect(project.layers).toHaveLength(1);
    expect(project.layers[0]).toMatchObject({ name: 'perso', x: 590, y: 260 });
    expect(selectedLayerId).toBe(project.layers[0].id);
  });

  it('annuler / rétablir', () => {
    const s = useEditor.getState();
    s.addImageLayers([asset]);
    s.updateLayer(useEditor.getState().project.layers[0].id, { name: 'renommé' });
    useEditor.getState().undo();
    expect(useEditor.getState().project.layers[0].name).toBe('perso');
    useEditor.getState().undo();
    expect(useEditor.getState().project.layers).toHaveLength(0);
    useEditor.getState().redo();
    useEditor.getState().redo();
    expect(useEditor.getState().project.layers[0].name).toBe('renommé');
  });

  it('un geste continu ne crée qu’une entrée d’historique', () => {
    const s = useEditor.getState();
    const id = s.addBone({ parentId: null, headX: 0, headY: 0, tailX: 10, tailY: 0 });
    const before = useEditor.getState().past.length;
    s.beginGesture();
    for (let i = 0; i < 10; i++) useEditor.getState().setBoneKey(id, 'rotation', i);
    s.endGesture();
    expect(useEditor.getState().past.length).toBe(before + 1);
    expect(useEditor.getState().project.tracks[id].rotation).toEqual([{ frame: 0, value: 9, interp: 'ease' }]);
  });

  it('refuse un parent qui créerait un cycle', () => {
    const s = useEditor.getState();
    const a = s.addBone({ parentId: null, headX: 0, headY: 0, tailX: 10, tailY: 0 });
    const b = useEditor.getState().addBone({ parentId: a, headX: 10, headY: 0, tailX: 20, tailY: 0 });
    useEditor.getState().updateBone(a, { parentId: b });
    expect(useEditor.getState().project.bones.find((x) => x.id === a)!.parentId).toBeNull();
  });

  it('supprimer un os rattache enfants et calques au parent', () => {
    const s = useEditor.getState();
    s.addImageLayers([asset]);
    const a = useEditor.getState().addBone({ parentId: null, headX: 0, headY: 0, tailX: 10, tailY: 0 });
    const b = useEditor.getState().addBone({ parentId: a, headX: 10, headY: 0, tailX: 20, tailY: 0 });
    const c = useEditor.getState().addBone({ parentId: b, headX: 20, headY: 0, tailX: 30, tailY: 0 });
    const layerId = useEditor.getState().project.layers[0].id;
    useEditor.getState().updateLayer(layerId, { boneId: b });
    useEditor.getState().deleteBone(b);
    const p = useEditor.getState().project;
    expect(p.bones.find((x) => x.id === c)!.parentId).toBe(a);
    expect(p.layers[0].boneId).toBe(a);
    expect(p.tracks[b]).toBeUndefined();
  });

  it('la découpe garde l’image d’origine', () => {
    const s = useEditor.getState();
    s.addImageLayers([asset]);
    const layerId = useEditor.getState().project.layers[0].id;
    const rem: Asset = { ...asset, id: 'rem', origin: 'derived' };
    const cut: Asset = { ...asset, id: 'cut', name: 'bras', width: 20, height: 40, origin: 'derived' };
    useEditor.getState().replaceLayerWithCut(layerId, rem, cut, 5, 7);
    const p = useEditor.getState().project;
    expect(Object.keys(p.assets).sort()).toEqual(['a1', 'cut', 'rem']);
    expect(p.layers.map((l) => l.assetId)).toEqual(['rem', 'cut']);
    expect(p.layers[1]).toMatchObject({ x: 595, y: 267 });
  });
});
