import { create } from 'zustand';
import { removeKey, setKey } from './interpolate';
import { descendants } from './rig';
import {
  emptyTracks,
  newProject,
  uid,
  type Asset,
  TRACK_PROPS,
  type Bone,
  type BoneTracks,
  type Interp,
  type Keyframe,
  type Layer,
  type Project,
  type ProjectSettings,
  type TrackProp,
} from './types';

export type Tool = 'select' | 'bone' | 'lasso' | 'pan';

const HISTORY_LIMIT = 100;

interface EditorState {
  project: Project;
  past: Project[];
  future: Project[];
  gesture: boolean;
  dirty: boolean;

  frame: number;
  playing: boolean;
  tool: Tool;
  selectedLayerId: string | null;
  selectedBoneId: string | null;
  onionSkin: boolean;
  status: { text: string; kind: 'info' | 'error' } | null;

  // historique
  commit: (fn: (p: Project) => Project) => void;
  beginGesture: () => void;
  endGesture: () => void;
  undo: () => void;
  redo: () => void;

  // projet
  resetProject: (settings?: Partial<ProjectSettings>) => void;
  loadProject: (p: Project) => void;
  updateSettings: (patch: Partial<ProjectSettings>) => void;
  markSaved: () => void;

  // calques
  addImageLayers: (assets: Asset[]) => void;
  /** Ajoute des pièces déjà positionnées (PSD) ; adapte le format du projet s'il est vide. */
  addPositionedLayers: (doc: { width: number; height: number; parts: { asset: Asset; x: number; y: number; visible: boolean }[] }) => void;
  updateLayer: (id: string, patch: Partial<Layer>) => void;
  moveLayer: (id: string, dir: 1 | -1) => void;
  addDrawings: (layerId: string, assets: Asset[]) => void;
  setDrawingKey: (layerId: string, index: number) => void;
  deleteLayer: (id: string) => void;
  replaceLayerWithCut: (layerId: string, remainder: Asset, cut: Asset, cutX: number, cutY: number) => void;

  // os
  addBone: (bone: Omit<Bone, 'id' | 'name'>) => string;
  updateBone: (id: string, patch: Partial<Bone>) => void;
  deleteBone: (id: string) => void;

  // clés
  setBoneKey: (boneId: string, prop: TrackProp, value: number) => void;
  deleteKeysAt: (boneId: string, frame: number) => void;
  applyKeys: (boneId: string, keys: { prop: TrackProp; frame: number; value: number; interp: Interp }[]) => void;
  setKeyInterp: (boneId: string, frame: number, interp: Interp) => void;

  // UI
  setFrame: (f: number) => void;
  setPlaying: (p: boolean) => void;
  setTool: (t: Tool) => void;
  select: (sel: { layerId?: string | null; boneId?: string | null }) => void;
  setOnionSkin: (v: boolean) => void;
  setStatus: (text: string, kind?: 'info' | 'error') => void;
}

export const useEditor = create<EditorState>((set, get) => ({
  project: newProject(),
  past: [],
  future: [],
  gesture: false,
  dirty: false,
  frame: 0,
  playing: false,
  tool: 'select',
  selectedLayerId: null,
  selectedBoneId: null,
  onionSkin: false,
  status: null,

  commit: (fn) => {
    const { project, past, gesture } = get();
    const next = fn(project);
    if (next === project) return;
    set({
      project: next,
      past: gesture ? past : [...past, project].slice(-HISTORY_LIMIT),
      future: gesture ? get().future : [],
      dirty: true,
    });
  },
  beginGesture: () => {
    const { project, past } = get();
    set({ gesture: true, past: [...past, project].slice(-HISTORY_LIMIT), future: [] });
  },
  endGesture: () => {
    const { past, project } = get();
    // si le geste n'a rien changé, on retire l'entrée d'historique
    if (past[past.length - 1] === project) set({ past: past.slice(0, -1) });
    set({ gesture: false });
  },
  undo: () => {
    const { past, project, future } = get();
    if (!past.length) return;
    set({ project: past[past.length - 1], past: past.slice(0, -1), future: [project, ...future], dirty: true });
    sanitizeSelection();
  },
  redo: () => {
    const { past, project, future } = get();
    if (!future.length) return;
    set({ project: future[0], future: future.slice(1), past: [...past, project], dirty: true });
    sanitizeSelection();
  },

  resetProject: (settings) =>
    set({ project: newProject(settings), past: [], future: [], frame: 0, selectedBoneId: null, selectedLayerId: null, dirty: false }),
  loadProject: (p) =>
    set({ project: p, past: [], future: [], frame: 0, selectedBoneId: null, selectedLayerId: null, dirty: false }),
  updateSettings: (patch) =>
    get().commit((p) => ({ ...p, settings: { ...p.settings, ...patch } })),
  markSaved: () => set({ dirty: false }),

  addImageLayers: (assets) => {
    let lastId: string | null = null;
    get().commit((p) => {
      const next = { ...p, assets: { ...p.assets }, layers: [...p.layers] };
      for (const a of assets) {
        next.assets[a.id] = a;
        lastId = uid('layer');
        next.layers.push({
          id: lastId,
          name: a.name.replace(/\.[^.]+$/, ''),
          assetId: a.id,
          x: Math.round((p.settings.width - a.width) / 2),
          y: Math.round((p.settings.height - a.height) / 2),
          boneId: null,
          visible: true,
        });
      }
      return next;
    });
    set({ selectedLayerId: lastId, selectedBoneId: null });
  },
  addPositionedLayers: (doc) => {
    get().commit((p) => {
      const empty = p.layers.length === 0;
      const settings = empty ? { ...p.settings, width: doc.width, height: doc.height } : p.settings;
      const ox = empty ? 0 : Math.round((p.settings.width - doc.width) / 2);
      const oy = empty ? 0 : Math.round((p.settings.height - doc.height) / 2);
      const next = { ...p, settings, assets: { ...p.assets }, layers: [...p.layers] };
      for (const part of doc.parts) {
        next.assets[part.asset.id] = part.asset;
        next.layers.push({
          id: uid('layer'),
          name: part.asset.name,
          assetId: part.asset.id,
          x: part.x + ox,
          y: part.y + oy,
          boneId: null,
          visible: part.visible,
        });
      }
      return next;
    });
    set({ selectedLayerId: null, selectedBoneId: null });
  },
  updateLayer: (id, patch) =>
    get().commit((p) => ({ ...p, layers: p.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)) })),
  addDrawings: (layerId, assets) =>
    get().commit((p) => ({
      ...p,
      assets: { ...p.assets, ...Object.fromEntries(assets.map((a) => [a.id, a])) },
      layers: p.layers.map((l) =>
        l.id === layerId ? { ...l, drawings: [...(l.drawings?.length ? l.drawings : [l.assetId]), ...assets.map((a) => a.id)] } : l,
      ),
    })),
  setDrawingKey: (layerId, index) => {
    const frame = get().frame;
    get().commit((p) => ({
      ...p,
      layers: p.layers.map((l) => (l.id === layerId ? { ...l, drawingKeys: setKey(l.drawingKeys ?? [], frame, index, 'constant') } : l)),
    }));
  },
  moveLayer: (id, dir) =>
    get().commit((p) => {
      const i = p.layers.findIndex((l) => l.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= p.layers.length) return p;
      const layers = [...p.layers];
      [layers[i], layers[j]] = [layers[j], layers[i]];
      return { ...p, layers };
    }),
  deleteLayer: (id) => {
    get().commit((p) => ({ ...p, layers: p.layers.filter((l) => l.id !== id) }));
    if (get().selectedLayerId === id) set({ selectedLayerId: null });
  },
  replaceLayerWithCut: (layerId, remainder, cut, cutX, cutY) => {
    const newId = uid('layer');
    get().commit((p) => {
      const i = p.layers.findIndex((l) => l.id === layerId);
      if (i < 0) return p;
      const src = p.layers[i];
      const layers = [...p.layers];
      // l'image d'origine reste dans les assets : seule la référence du calque change
      layers[i] = { ...src, assetId: remainder.id };
      layers.splice(i + 1, 0, {
        id: newId,
        name: cut.name,
        assetId: cut.id,
        x: src.x + cutX,
        y: src.y + cutY,
        boneId: src.boneId,
        visible: true,
      });
      return { ...p, assets: { ...p.assets, [remainder.id]: remainder, [cut.id]: cut }, layers };
    });
    set({ selectedLayerId: newId, selectedBoneId: null });
  },

  addBone: (bone) => {
    const id = uid('bone');
    get().commit((p) => ({
      ...p,
      bones: [...p.bones, { ...bone, id, name: `Os ${p.bones.length + 1}` }],
      tracks: { ...p.tracks, [id]: emptyTracks() },
    }));
    set({ selectedBoneId: id, selectedLayerId: null });
    return id;
  },
  updateBone: (id, patch) =>
    get().commit((p) => {
      if (patch.parentId && (patch.parentId === id || descendants(p, id).has(patch.parentId))) return p;
      return { ...p, bones: p.bones.map((b) => (b.id === id ? { ...b, ...patch } : b)) };
    }),
  deleteBone: (id) => {
    get().commit((p) => {
      const bone = p.bones.find((b) => b.id === id);
      if (!bone) return p;
      const tracks = { ...p.tracks };
      delete tracks[id];
      return {
        ...p,
        bones: p.bones.filter((b) => b.id !== id).map((b) => (b.parentId === id ? { ...b, parentId: bone.parentId } : b)),
        layers: p.layers.map((l) => (l.boneId === id ? { ...l, boneId: bone.parentId } : l)),
        tracks,
      };
    });
    if (get().selectedBoneId === id) set({ selectedBoneId: null });
  },

  setBoneKey: (boneId, prop, value) => {
    const frame = get().frame;
    get().commit((p) => {
      const t = p.tracks[boneId] ?? emptyTracks();
      return { ...p, tracks: { ...p.tracks, [boneId]: { ...t, [prop]: setKey(t[prop] ?? [], frame, value) } } };
    });
  },
  applyKeys: (boneId, keys) =>
    get().commit((p) => {
      let t = { ...(p.tracks[boneId] ?? emptyTracks()) };
      for (const k of keys) t = { ...t, [k.prop]: setKey(t[k.prop] ?? [], k.frame, k.value, k.interp) };
      return { ...p, tracks: { ...p.tracks, [boneId]: t } };
    }),
  deleteKeysAt: (boneId, frame) =>
    get().commit((p) => {
      const t = p.tracks[boneId];
      if (!t) return p;
      return {
        ...p,
        tracks: { ...p.tracks, [boneId]: mapTracks(t, (ks) => removeKey(ks, frame)) },
      };
    }),
  setKeyInterp: (boneId, frame, interp) =>
    get().commit((p) => {
      const t = p.tracks[boneId];
      if (!t) return p;
      const upd = (ks: typeof t.rotation) => ks.map((k) => (k.frame === frame ? { ...k, interp } : k));
      return { ...p, tracks: { ...p.tracks, [boneId]: mapTracks(t, upd) } };
    }),

  setFrame: (f) => {
    const max = get().project.settings.durationFrames - 1;
    set({ frame: Math.max(0, Math.min(max, Math.round(f))) });
  },
  setPlaying: (playing) => set({ playing }),
  setTool: (tool) => set({ tool }),
  select: ({ layerId, boneId }) =>
    set({
      selectedLayerId: layerId === undefined ? get().selectedLayerId : layerId,
      selectedBoneId: boneId === undefined ? get().selectedBoneId : boneId,
    }),
  setOnionSkin: (onionSkin) => set({ onionSkin }),
  setStatus: (text, kind = 'info') => set({ status: { text, kind } }),
}));

function mapTracks(t: BoneTracks, fn: (k: Keyframe[]) => Keyframe[]): BoneTracks {
  const out = emptyTracks();
  for (const prop of TRACK_PROPS) out[prop] = fn(t[prop] ?? []);
  return out;
}

function sanitizeSelection() {
  const s = useEditor.getState();
  const { project } = s;
  useEditor.setState({
    selectedLayerId: project.layers.some((l) => l.id === s.selectedLayerId) ? s.selectedLayerId : null,
    selectedBoneId: project.bones.some((b) => b.id === s.selectedBoneId) ? s.selectedBoneId : null,
  });
}
