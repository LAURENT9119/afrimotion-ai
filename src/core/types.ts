/** Modèle de données du projet AfriMotion (format versionné, indépendant de l'IA). */

export const PROJECT_FORMAT_VERSION = 1;

export type Interp = 'linear' | 'ease' | 'constant';

export interface Keyframe {
  frame: number;
  value: number;
  /** Interpolation utilisée entre cette clé et la suivante. */
  interp: Interp;
}

export type TrackProp = 'rotation' | 'tx' | 'ty';

export type BoneTracks = Record<TrackProp, Keyframe[]>;

export interface Bone {
  id: string;
  name: string;
  parentId: string | null;
  /** Pose de repos, en coordonnées projet : origine (pivot) et extrémité de l'os. */
  headX: number;
  headY: number;
  tailX: number;
  tailY: number;
}

export interface Asset {
  id: string;
  name: string;
  /** Image encodée (data URL PNG/JPEG). L'image source n'est jamais modifiée. */
  dataUrl: string;
  width: number;
  height: number;
  /** Provenance : import direct de l'utilisateur, ou dérivé (découpe…). */
  origin: 'import' | 'derived';
}

export interface Layer {
  id: string;
  name: string;
  assetId: string;
  /** Position de repos (coin haut-gauche) en coordonnées projet. */
  x: number;
  y: number;
  boneId: string | null;
  visible: boolean;
}

export interface ProjectSettings {
  name: string;
  width: number;
  height: number;
  fps: number;
  durationFrames: number;
  background: string; // couleur CSS ou 'transparent'
}

export interface Project {
  format: 'afrimotion';
  version: number;
  settings: ProjectSettings;
  assets: Record<string, Asset>;
  /** Ordre d'affichage : index 0 = arrière-plan. */
  layers: Layer[];
  bones: Bone[];
  tracks: Record<string, BoneTracks>;
}

export function emptyTracks(): BoneTracks {
  return { rotation: [], tx: [], ty: [] };
}

export function newProject(partial: Partial<ProjectSettings> = {}): Project {
  return {
    format: 'afrimotion',
    version: PROJECT_FORMAT_VERSION,
    settings: {
      name: 'Nouveau projet',
      width: 1280,
      height: 720,
      fps: 24,
      durationFrames: 48,
      background: '#ffffff',
      ...partial,
    },
    assets: {},
    layers: [],
    bones: [],
    tracks: {},
  };
}

let counter = 0;
export function uid(prefix: string): string {
  counter += 1;
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}${counter}`;
}
