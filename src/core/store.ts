import { emptyCamera, type CameraProp } from './camera';
import { create } from 'zustand';
import type { Effect } from './effects';
import { evaluateTrack, removeKey, setKey } from './interpolate';
import { bonePoseAt, descendants } from './rig';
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
  type Pose,
  type ProjectAudio,
  type Project,
  type ProjectSettings,
  type TrackProp,
} from './types';

export type Tool = 'select' | 'bone' | 'lasso' | 'wand' | 'sam' | 'paint' | 'pan';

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
  /** Le viewport montre l'image à travers la caméra animée (comme à l'export). */
  cameraView: boolean;
  /** Chapitre du guide ouvert (null = fermé). */
  guide: string | null;
  setGuide: (g: string | null) => void;
  /** Tolérance de la baguette magique (0–1). */
  wandTolerance: number;
  /** Pot de peinture : couleur et fermeture des trous du trait (px). */
  paintColor: string;
  paintGap: number;
  setPaint: (patch: { paintColor?: string; paintGap?: number }) => void;
  setWandTolerance: (v: number) => void;
  /** État du modèle de découpe IA. */
  samStatus: { state: 'absent' | 'loading' | 'ready' | 'error'; progress?: number; message?: string };
  setSamStatus: (s: EditorState['samStatus']) => void;
  setCameraView: (v: boolean) => void;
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
  /** Remplace l'image d'un calque par une image dérivée (fond retiré, redimensionnée…), avec décalage éventuel. */
  replaceLayerAsset: (layerId: string, asset: Asset, dx?: number, dy?: number) => void;
  setDrawingKey: (layerId: string, index: number) => void;
  deleteLayer: (id: string) => void;
  replaceLayerWithCut: (layerId: string, remainder: Asset, cut: Asset, cutX: number, cutY: number) => void;
  /** Animatique : chaque case du storyboard devient un plan plein cadre, à la suite. */
  buildAnimatic: (
    sheetLayerId: string | null,
    shots: { asset: Asset; seconds: number; caption?: Asset | null; focus?: { x: number; y: number } }[],
    size: { width: number; height: number },
    opts?: { fade?: number; motion?: boolean },
  ) => void;
  /** Remplace un calque par ses pièces séparées (découpage automatique d'une planche). */
  splitLayer: (layerId: string, pieces: { asset: Asset; x: number; y: number }[]) => void;

  // os
  addBone: (bone: Omit<Bone, 'id' | 'name'>) => string;
  updateBone: (id: string, patch: Partial<Bone>) => void;
  deleteBone: (id: string) => void;

  // clés
  setBoneKey: (boneId: string, prop: TrackProp, value: number) => void;
  deleteKeysAt: (boneId: string, frame: number) => void;
  applyKeys: (boneId: string, keys: { prop: TrackProp; frame: number; value: number; interp: Interp }[]) => void;
  setKeyInterp: (boneId: string, frame: number, interp: Interp) => void;

  // caméra
  setCameraKey: (prop: CameraProp, value: number, frame?: number, interp?: Interp) => void;
  deleteCameraKeysAt: (frame: number) => void;

  // effets
  selectedEffectId: string | null;
  addEffect: (e: Effect) => void;
  updateEffect: (id: string, patch: Partial<Effect>) => void;
  deleteEffect: (id: string) => void;
  selectEffect: (id: string | null) => void;

  // son et synchro labiale
  setAudio: (audio: ProjectAudio | null) => void;
  updateAudio: (patch: Partial<ProjectAudio>) => void;
  /** Remplace les clés de dessin du calque entre `from` et `to` par celles fournies. */
  replaceDrawingKeys: (layerId: string, from: number, to: number, keys: { frame: number; index: number }[]) => void;

  // expressions / poses
  savePose: (name: string, rootBoneId: string) => void;
  applyPose: (poseId: string, interp?: Interp) => void;
  deletePose: (poseId: string) => void;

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
  cameraView: false,
  guide: null,
  wandTolerance: 0.15,
  paintColor: '#e8b48a',
  paintGap: 2,
  samStatus: { state: 'absent' },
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
    get().commit((p0) => {
      // premier décor importé dans un projet vide : le projet prend son format (pair, pour le H.264)
      const first = assets[0];
      const adopt = p0.layers.length === 0 && first && first.width >= 640 && first.height >= 360 && first.width <= 4096 && first.height <= 4096 && first.width >= first.height;
      const p = adopt ? { ...p0, settings: { ...p0.settings, width: first.width & ~1, height: first.height & ~1 } } : p0;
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
  replaceLayerAsset: (layerId, asset, dx = 0, dy = 0) =>
    get().commit((p) => ({
      ...p,
      assets: { ...p.assets, [asset.id]: asset },
      layers: p.layers.map((l) => {
        if (l.id !== layerId) return l;
        // si l'image remplacée faisait partie des dessins de remplacement, on garde la liste cohérente
        const drawings = l.drawings?.map((id) => (id === l.assetId ? asset.id : id));
        return { ...l, assetId: asset.id, x: l.x + dx, y: l.y + dy, ...(drawings ? { drawings } : {}) };
      }),
    })),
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
  buildAnimatic: (sheetLayerId, shots, size, opts = {}) => {
    const fade = opts.fade ?? 6;
    const motion = opts.motion ?? true;
    get().commit((p0) => {
      const p = { ...p0, settings: { ...p0.settings, width: size.width, height: size.height } };
      const fps = p.settings.fps;
      let t = 0;
      const layers = p.layers.filter((l) => l.id !== sheetLayerId);
      const bones = [...p.bones];
      const tracks = { ...p.tracks };
      const assets = { ...p.assets };
      shots.forEach((s, i) => {
        const len = Math.max(1, Math.round(s.seconds * fps));
        const first = i === 0;
        const last = i === shots.length - 1;
        const from = t;
        const to = t + len - 1 + (last ? 0 : fade);
        assets[s.asset.id] = s.asset;
        const x = Math.round((size.width - s.asset.width) / 2);
        const y = Math.round((size.height - s.asset.height) / 2);
        let boneId: string | null = null;
        if (motion) {
          // un os par plan : la caméra « pousse » vers le centre d'intérêt de la case
          boneId = uid('bone');
          const fx = x + (s.focus?.x ?? 0.5) * s.asset.width;
          const fy = y + (s.focus?.y ?? 0.45) * s.asset.height;
          bones.push({ id: boneId, name: `Mouvement plan ${i + 1}`, parentId: null, headX: fx, headY: fy, tailX: fx + 60, tailY: fy });
          const pushIn = i % 3 !== 2;
          const z0 = pushIn ? 1 : 1.12;
          const z1 = pushIn ? 1.12 : 1;
          const drift = (i % 2 ? -1 : 1) * Math.min(40, size.width * 0.02);
          const tr = emptyTracks();
          const k = (f: number, v: number) => ({ frame: f, value: v, interp: 'linear' as const });
          // la case est déjà agrandie d'un peu pour couvrir l'image : le mouvement ne montre jamais le bord
          tr.scaleX = [k(from, z0), k(to, z1)];
          tr.scaleY = [k(from, z0), k(to, z1)];
          tr.tx = [k(from, -drift / 2), k(to, drift / 2)];
          tracks[boneId] = tr;
        }
        layers.push({ id: uid('layer'), name: `Plan ${i + 1}`, assetId: s.asset.id, x, y, boneId, visible: true, from, to, ...(first ? {} : { fade }) });
        if (s.caption) {
          assets[s.caption.id] = s.caption;
          layers.push({
            id: uid('layer'),
            name: `Dialogue ${i + 1}`,
            assetId: s.caption.id,
            x: Math.round((size.width - s.caption.width) / 2),
            y: Math.round(size.height - s.caption.height - size.height * 0.05),
            boneId: null,
            visible: true,
            from: from + Math.min(4, len - 1),
            to: t + len - 1,
            fade: 3,
          });
        }
        t += len;
      });
      // les dialogues passent toujours devant les plans
      layers.sort((a, b) => Number(a.name.startsWith('Dialogue')) - Number(b.name.startsWith('Dialogue')));
      return { ...p, settings: { ...p.settings, durationFrames: Math.max(1, t) }, assets, layers, bones, tracks, camera: emptyCamera() };
    });
    set({ selectedLayerId: null, frame: 0 });
  },
  splitLayer: (layerId, pieces) => {
    get().commit((p) => {
      const i = p.layers.findIndex((l) => l.id === layerId);
      if (i < 0 || !pieces.length) return p;
      const src = p.layers[i];
      const layers = [...p.layers];
      layers.splice(
        i,
        1,
        ...pieces.map((pc, n) => ({
          id: uid('layer'),
          name: `${src.name} ${n + 1}`,
          assetId: pc.asset.id,
          x: src.x + pc.x,
          y: src.y + pc.y,
          boneId: src.boneId,
          visible: true,
          ...(src.parallax !== undefined ? { parallax: src.parallax } : {}),
        })),
      );
      return { ...p, assets: { ...p.assets, ...Object.fromEntries(pieces.map((pc) => [pc.asset.id, pc.asset])) }, layers };
    });
    set({ selectedLayerId: null });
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
  setCameraKey: (prop, value, frame, interp) => {
    const f = frame ?? get().frame;
    get().commit((p) => {
      const c = p.camera ?? emptyCamera();
      return { ...p, camera: { ...c, [prop]: setKey(c[prop], f, value, interp) } };
    });
  },
  deleteCameraKeysAt: (frame) =>
    get().commit((p) => {
      if (!p.camera) return p;
      const c = p.camera;
      return { ...p, camera: { x: removeKey(c.x, frame), y: removeKey(c.y, frame), zoom: removeKey(c.zoom, frame), rotation: removeKey(c.rotation, frame) } };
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

  selectedEffectId: null,
  addEffect: (e) => {
    get().commit((p) => ({ ...p, effects: [...(p.effects ?? []), e] }));
    set({ selectedEffectId: e.id, selectedBoneId: null, selectedLayerId: null });
  },
  updateEffect: (id, patch) =>
    get().commit((p) => ({ ...p, effects: (p.effects ?? []).map((e) => (e.id === id ? { ...e, ...patch } : e)) })),
  deleteEffect: (id) => {
    get().commit((p) => ({ ...p, effects: (p.effects ?? []).filter((e) => e.id !== id) }));
    if (get().selectedEffectId === id) set({ selectedEffectId: null });
  },
  selectEffect: (id) => set({ selectedEffectId: id, ...(id ? { selectedBoneId: null, selectedLayerId: null } : {}) }),

  setAudio: (audio) => get().commit((p) => ({ ...p, audio })),
  updateAudio: (patch) => get().commit((p) => (p.audio ? { ...p, audio: { ...p.audio, ...patch } } : p)),
  replaceDrawingKeys: (layerId, from, to, keys) =>
    get().commit((p) => ({
      ...p,
      layers: p.layers.map((l) => {
        if (l.id !== layerId) return l;
        const kept = (l.drawingKeys ?? []).filter((k) => k.frame < from || k.frame > to);
        const added = keys.filter((k) => k.frame >= from && k.frame <= to).map((k) => ({ frame: k.frame, value: k.index, interp: 'constant' as const }));
        return { ...l, drawingKeys: [...kept, ...added].sort((a, b) => a.frame - b.frame) };
      }),
    })),

  savePose: (name, rootBoneId) => {
    const { project, frame } = get();
    const ids = [rootBoneId, ...descendants(project, rootBoneId)];
    const bones: Pose['bones'] = {};
    for (const id of ids) {
      const pose = bonePoseAt(project, id, frame);
      bones[id] = { rotation: pose.rotationDeg, tx: pose.tx, ty: pose.ty, scaleX: pose.scaleX, scaleY: pose.scaleY };
    }
    // la pose racine ne garde pas sa rotation/position : une expression ne doit pas faire bouger la tête entière
    bones[rootBoneId] = {};
    const drawings: Pose['drawings'] = {};
    for (const l of project.layers) {
      if (!l.boneId || !ids.includes(l.boneId) || !l.drawings?.length) continue;
      const k = l.drawingKeys ?? [];
      drawings[l.id] = k.length && frame >= k[0].frame ? Math.round(evaluateTrack(k, frame)) : 0;
    }
    get().commit((p) => ({ ...p, poses: [...(p.poses ?? []), { id: uid('pose'), name, bones, drawings }] }));
  },
  applyPose: (poseId, interp = 'ease') => {
    const { project, frame } = get();
    const pose = project.poses?.find((x) => x.id === poseId);
    if (!pose) return;
    get().commit((p) => {
      const tracks = { ...p.tracks };
      for (const [bid, vals] of Object.entries(pose.bones)) {
        if (!p.bones.some((b) => b.id === bid)) continue;
        let t = { ...(tracks[bid] ?? emptyTracks()) };
        for (const prop of TRACK_PROPS) {
          const v = vals[prop];
          if (v !== undefined) t = { ...t, [prop]: setKey(t[prop] ?? [], frame, v, interp) };
        }
        tracks[bid] = t;
      }
      const layers = p.layers.map((l) =>
        pose.drawings[l.id] !== undefined ? { ...l, drawingKeys: setKey(l.drawingKeys ?? [], frame, pose.drawings[l.id], 'constant') } : l,
      );
      return { ...p, tracks, layers };
    });
  },
  deletePose: (poseId) => get().commit((p) => ({ ...p, poses: (p.poses ?? []).filter((x) => x.id !== poseId) })),

  setFrame: (f) => {
    const max = get().project.settings.durationFrames - 1;
    set({ frame: Math.max(0, Math.min(max, Math.round(f))) });
  },
  setPlaying: (playing) => set({ playing }),
  setTool: (tool) => set({ tool }),
  select: ({ layerId, boneId }) =>
    set({
      selectedEffectId: layerId || boneId ? null : get().selectedEffectId,
      selectedLayerId: layerId === undefined ? get().selectedLayerId : layerId,
      selectedBoneId: boneId === undefined ? get().selectedBoneId : boneId,
    }),
  setOnionSkin: (onionSkin) => set({ onionSkin }),
  setCameraView: (cameraView) => set({ cameraView }),
  setGuide: (guide) => set({ guide }),
  setWandTolerance: (wandTolerance) => set({ wandTolerance }),
  setPaint: (patch) => set(patch),
  setSamStatus: (samStatus) => set({ samStatus }),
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
