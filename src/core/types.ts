import type { CameraTracks } from './camera';
/** Modèle de données du projet AfriMotion (format versionné, indépendant de l'IA). */
import type { Effect } from './effects';

export const PROJECT_FORMAT_VERSION = 1;

export type Interp =
  | 'linear'
  | 'ease'
  | 'ease-in'
  | 'ease-out'
  | 'anticipation'
  | 'overshoot'
  | 'anticipation-overshoot'
  | 'bounce'
  | 'elastic'
  | 'constant';

export const INTERPS: Interp[] = [
  'ease', 'linear', 'ease-in', 'ease-out', 'anticipation', 'overshoot', 'anticipation-overshoot', 'bounce', 'elastic', 'constant',
];

export interface Keyframe {
  frame: number;
  value: number;
  /** Interpolation utilisée entre cette clé et la suivante. */
  interp: Interp;
}

export type TrackProp = 'rotation' | 'tx' | 'ty' | 'scaleX' | 'scaleY';

export const TRACK_PROPS: TrackProp[] = ['rotation', 'tx', 'ty', 'scaleX', 'scaleY'];

/** Valeur neutre d'une propriété quand la piste est vide. */
export const TRACK_DEFAULT: Record<TrackProp, number> = { rotation: 0, tx: 0, ty: 0, scaleX: 1, scaleY: 1 };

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
  /** Mouvement secondaire : l'os suit son parent avec retard et rebond (cheveux, tissus…). */
  spring?: SpringSettings | null;
}

export interface SpringSettings {
  /** 0 = très souple, 1 = raide. */
  stiffness: number;
  /** 0 = oscille longtemps, 1 = s'arrête vite. */
  damping: number;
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
  /** rigide : suit un seul os ; maillage : se déforme avec l'os, son parent et ses enfants. */
  deform?: 'rigid' | 'mesh';
  /** Os qui déforment le maillage (mode maillage). */
  meshBones?: string[];
  /** Dessins de remplacement (mains, bouches…) : la 1re entrée est le dessin de base. */
  drawings?: string[];
  /** Clés de choix du dessin (valeur = index dans `drawings`, toujours tenue). */
  drawingKeys?: Keyframe[];
  /** Profondeur pour la caméra : 1 = plan des personnages, 0 = fixe (ciel), >1 = premier plan. */
  parallax?: number;
  /** Lumière et ombre : fondre un personnage dans la lumière du décor. */
  look?: LayerLook;
  /** Visible seulement entre ces images (plans d'une animatique). */
  from?: number;
  to?: number;
  /** Fondu d'entrée (images) au début de la plage : fondu enchaîné entre plans. */
  fade?: number;
}

export interface LayerLook {
  /** Teinte de la lumière ambiante (ex. orangé du coucher de soleil) et sa force 0..1. */
  tint: string;
  tintAmount: number;
  /** Liseré de lumière : couleur, largeur (px) et direction d'où vient la lumière (degrés, 0 = droite, -90 = haut). */
  rimColor: string;
  rimWidth: number;
  rimAngle: number;
  /** Ombre portée au sol : opacité 0..1 (0 = aucune), ligne du sol (y projet), longueur et inclinaison, flou (px). */
  shadow: number;
  shadowGround: number;
  shadowLength: number;
  shadowSkew: number;
  shadowBlur: number;
  /** Ambiance couleur d'un croquis : le noir devient `dark`, le blanc devient `light` (0 = désactivé). */
  toneDark?: string;
  toneLight?: string;
  toneAmount?: number;
}

export interface ProjectSettings {
  name: string;
  width: number;
  height: number;
  fps: number;
  durationFrames: number;
  background: string; // couleur CSS ou 'transparent'
  /** Flou de mouvement : part de l'image pendant laquelle l'obturateur est ouvert (0 = aucun, 0,5 = cinéma). */
  motionBlur?: number;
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
  /** Effets procéduraux (pluie, poussière, explosion, eau, vent). */
  effects?: Effect[];
  /** Bibliothèque d'expressions et de poses enregistrées. */
  poses?: Pose[];
  /** Piste son (dialogue) pour la synchronisation labiale et l'export. */
  audio?: ProjectAudio | null;
  /** Caméra 2D animée (travelling, zoom, rotation). */
  camera?: CameraTracks;
}

export interface ProjectAudio {
  name: string;
  dataUrl: string;
  /** Image à laquelle le son commence. */
  offsetFrame: number;
  /** Durée en secondes. */
  duration: number;
}

/** Pose enregistrée (ex. expression « Joie ») : valeurs d'os et dessins de remplacement. */
export interface Pose {
  id: string;
  name: string;
  bones: Record<string, Partial<Record<TrackProp, number>>>;
  /** Index du dessin de remplacement par calque. */
  drawings: Record<string, number>;
}

export function emptyTracks(): BoneTracks {
  return { rotation: [], tx: [], ty: [], scaleX: [], scaleY: [] };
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
