import { evaluateTrack } from './interpolate';
import { multiply, type Mat } from './math2d';
import type { Keyframe, Project } from './types';

/** Caméra 2D animée : centre visé (x, y), zoom et rotation (degrés). */
export interface CameraTracks {
  x: Keyframe[];
  y: Keyframe[];
  zoom: Keyframe[];
  rotation: Keyframe[];
}
export type CameraProp = keyof CameraTracks;
export const CAMERA_PROPS: CameraProp[] = ['x', 'y', 'zoom', 'rotation'];

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
  rotation: number;
}

export function emptyCamera(): CameraTracks {
  return { x: [], y: [], zoom: [], rotation: [] };
}

export function cameraDefault(project: Project): CameraState {
  return { x: project.settings.width / 2, y: project.settings.height / 2, zoom: 1, rotation: 0 };
}

export function cameraAt(project: Project, frame: number): CameraState {
  const d = cameraDefault(project);
  const c = project.camera;
  if (!c) return d;
  return {
    x: evaluateTrack(c.x, frame, d.x),
    y: evaluateTrack(c.y, frame, d.y),
    zoom: Math.max(0.05, evaluateTrack(c.zoom, frame, d.zoom)),
    rotation: evaluateTrack(c.rotation, frame, d.rotation),
  };
}

export function hasCamera(project: Project): boolean {
  const c = project.camera;
  return !!c && CAMERA_PROPS.some((k) => c[k].length > 0);
}

/**
 * Matrice caméra pour un plan de profondeur donné.
 * parallaxe 1 = plan du personnage (suit la caméra), 0 = fixe (ciel lointain), >1 = premier plan.
 * Le zoom aussi est pondéré : les plans lointains grossissent moins, ce qui donne la profondeur.
 */
export function cameraMatrix(project: Project, frame: number, parallax = 1): Mat {
  const { width: W, height: H } = project.settings;
  const cam = cameraAt(project, frame);
  const p = Math.max(0, parallax);
  const cx = W / 2 + (cam.x - W / 2) * p;
  const cy = H / 2 + (cam.y - H / 2) * p;
  const z = Math.pow(cam.zoom, p);
  const r = (-cam.rotation * p * Math.PI) / 180;
  const cos = Math.cos(r) * z;
  const sin = Math.sin(r) * z;
  // T(W/2,H/2) · R·S · T(-cx,-cy)
  return multiply([cos, sin, -sin, cos, W / 2, H / 2], [1, 0, 0, 1, -cx, -cy]);
}
