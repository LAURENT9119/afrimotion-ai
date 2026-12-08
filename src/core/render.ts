import { cameraMatrix, hasCamera } from './camera';
import { drawWithLook, lookActive } from './look';
import { drawEffect } from './effects';
import { drawMeshGL } from './glmesh';
import { evaluateTrack } from './interpolate';
import { getAlphaSampler, getImage } from './images';
import { apply, invert, multiply, type Mat } from './math2d';
import { buildMesh, skinVertices, type Mesh } from './mesh';
import { boneLength, computePose, layerTransform } from './rig';
import type { Bone, Layer, Project } from './types';

const meshCache = new WeakMap<Bone[], Map<string, Mesh>>();

/** Dessin affiché par un calque à une image donnée (dessins de remplacement). */
export function assetIdAt(layer: Layer, frame: number | null): string {
  if (frame === null || !layer.drawings?.length || !layer.drawingKeys?.length) return layer.assetId;
  // avant la première clé, on montre le dessin de base
  if (frame < layer.drawingKeys[0].frame) return layer.assetId;
  const idx = Math.round(evaluateTrack(layer.drawingKeys, frame));
  return layer.drawings[idx] ?? layer.assetId;
}

export function meshFor(project: Project, layer: Layer, assetId = layer.assetId): Mesh | null {
  const asset = project.assets[assetId];
  const ids = (layer.meshBones?.length ? layer.meshBones : layer.boneId ? [layer.boneId] : []).filter((id) =>
    project.bones.some((b) => b.id === id),
  );
  if (!asset || !ids.length) return null;
  let byLayer = meshCache.get(project.bones);
  if (!byLayer) meshCache.set(project.bones, (byLayer = new Map()));
  const key = `${layer.id}|${asset.id}|${layer.x}|${layer.y}|${ids.join(',')}`;
  let mesh = byLayer.get(key);
  if (!mesh) {
    const alpha = getAlphaSampler(asset);
    if (!alpha) return null;
    mesh = buildMesh(asset.width, asset.height, layer.x, layer.y, ids.map((id) => project.bones.find((b) => b.id === id)!), alpha);
    byLayer.set(key, mesh);
  }
  return mesh;
}

/** Dessine une image déformée triangle par triangle (affine par triangle). */
function drawMesh(ctx: CanvasRenderingContext2D, img: CanvasImageSource, mesh: Mesh, world: Float32Array, iw: number, ih: number) {
  const t = ctx.getTransform();
  const px = 0.6 / (Math.hypot(t.a, t.b) || 1); // recouvrement pour masquer les jointures
  const { verts, tris } = mesh;
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i] * 2;
    const b = tris[i + 1] * 2;
    const c = tris[i + 2] * 2;
    const u0 = verts[a], v0 = verts[a + 1], u1 = verts[b], v1 = verts[b + 1], u2 = verts[c], v2 = verts[c + 1];
    const x0 = world[a], y0 = world[a + 1], x1 = world[b], y1 = world[b + 1], x2 = world[c], y2 = world[c + 1];
    const S: Mat = [u1 - u0, v1 - v0, u2 - u0, v2 - v0, u0, v0];
    const D: Mat = [x1 - x0, y1 - y0, x2 - x0, y2 - y0, x0, y0];
    const M = multiply(D, invert(S));
    const cx = (x0 + x1 + x2) / 3;
    const cy = (y0 + y1 + y2) / 3;
    const grow = (x: number, y: number): [number, number] => {
      const dx = x - cx;
      const dy = y - cy;
      const l = Math.hypot(dx, dy) || 1;
      return [x + (dx / l) * px, y + (dy / l) * px];
    };
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(...grow(x0, y0));
    ctx.lineTo(...grow(x1, y1));
    ctx.lineTo(...grow(x2, y2));
    ctx.closePath();
    ctx.clip();
    ctx.transform(...M);
    const sx = Math.max(0, Math.floor(Math.min(u0, u1, u2)) - 1);
    const sy = Math.max(0, Math.floor(Math.min(v0, v1, v2)) - 1);
    const sw = Math.min(iw, Math.ceil(Math.max(u0, u1, u2)) + 1) - sx;
    const sh = Math.min(ih, Math.ceil(Math.max(v0, v1, v2)) + 1) - sy;
    if (sw > 0 && sh > 0) ctx.drawImage(img, sx, sy, sw, sh, sx, sy, sw, sh);
    ctx.restore();
  }
}

export interface RenderOptions {
  /** null = pose de repos (mode rig). */
  frame: number | null;
  showBones?: boolean;
  selectedBoneId?: string | null;
  selectedLayerId?: string | null;
  /** Transformation vue (zoom/déplacement) appliquée avant le dessin. */
  view?: Mat;
  drawBackground?: boolean;
  onionFrames?: number[];
  /** Applique le flou de mouvement réglé dans le projet (export et lecture). */
  motionBlur?: boolean;
  /** Rend la scène à travers la caméra animée (export, « vue caméra »). */
  camera?: boolean;
}

export function drawLayers(
  ctx: CanvasRenderingContext2D,
  project: Project,
  frame: number | null,
  alpha = 1,
  drawingFrame: number | null = frame,
  camera = false,
) {
  const pose = computePose(project, frame);
  const useCam = camera && frame !== null && hasCamera(project);
  const withCam = (parallax: number | undefined, draw: () => void) => {
    if (!useCam) return draw();
    ctx.save();
    ctx.transform(...cameraMatrix(project, frame!, parallax ?? 1));
    draw();
    ctx.restore();
  };
  const effects = frame === null || alpha < 1 ? [] : project.effects ?? [];
  for (const e of effects) if (!e.front) withCam(1, () => drawEffect(ctx, e, frame!, project.settings.fps));
  for (const layer of project.layers) {
    if (!layer.visible) continue;
    if (drawingFrame !== null && ((layer.from !== undefined && drawingFrame < layer.from) || (layer.to !== undefined && drawingFrame > layer.to))) continue;
    const fa = layer.fade && drawingFrame !== null && layer.from !== undefined ? Math.max(0, Math.min(1, (drawingFrame - layer.from + 1) / (layer.fade + 1))) : 1;
    if (fa <= 0) continue;
    withCam(layer.parallax, () => (lookActive(layer.look) ? drawWithLook(ctx, layer.look, (c) => drawLayer(layer, c, alpha), fa) : drawLayer(layer, ctx, alpha * fa)));
  }
  for (const e of effects) if (e.front) withCam(1, () => drawEffect(ctx, e, frame!, project.settings.fps));
  return pose;

  function drawLayer(layer: Project['layers'][number], ctx: CanvasRenderingContext2D, alpha: number) {
    const asset = project.assets[assetIdAt(layer, drawingFrame)];
    const img = asset && getImage(asset);
    if (!img) return;
    if (layer.deform === 'mesh') {
      const mesh = meshFor(project, layer, asset.id);
      if (mesh) {
        const world = skinVertices(mesh, layer.x, layer.y, project, pose);
        if (!drawMeshGL(ctx, img, mesh, world, asset.width, asset.height, alpha)) {
          // repli sans WebGL : triangles en Canvas 2D
          ctx.save();
          ctx.globalAlpha = alpha;
          drawMesh(ctx, img, mesh, world, asset.width, asset.height);
          ctx.restore();
        }
        return;
      }
    }
    const m = layerTransform(project, layer.id, pose);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.transform(...m);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  }
}


const BLUR_SAMPLES = 12;
let blurCanvas: HTMLCanvasElement | null = null;

/**
 * Flou de mouvement : moyenne de plusieurs instants entre l'image précédente et l'image courante.
 * Les parties immobiles restent nettes ; seuls les gestes rapides laissent une traînée.
 */
function drawBlurred(ctx: CanvasRenderingContext2D, project: Project, frame: number, shutter: number, camera: boolean) {
  blurCanvas ??= document.createElement('canvas');
  const c = blurCanvas;
  if (c.width !== ctx.canvas.width || c.height !== ctx.canvas.height) {
    c.width = ctx.canvas.width;
    c.height = ctx.canvas.height;
  }
  const bctx = c.getContext('2d')!;
  // fond actuel (couleur ou transparence) copié pour que chaque échantillon soit complet
  const base = document.createElement('canvas');
  base.width = c.width;
  base.height = c.height;
  base.getContext('2d')!.drawImage(ctx.canvas, 0, 0);
  const t = ctx.getTransform();
  let pose = computePose(project, frame);
  for (let i = 0; i < BLUR_SAMPLES; i++) {
    const f = Math.max(0, frame - shutter * (1 - i / (BLUR_SAMPLES - 1)));
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.clearRect(0, 0, c.width, c.height);
    bctx.drawImage(base, 0, 0);
    bctx.setTransform(t);
    // les dessins de remplacement ne se fondent pas entre eux : on garde celui de l'image
    pose = drawLayers(bctx, project, f, 1, frame, camera);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1 / (i + 1);
    ctx.drawImage(c, 0, 0);
    ctx.restore();
  }
  return pose;
}

export function renderScene(ctx: CanvasRenderingContext2D, project: Project, opts: RenderOptions) {
  const { width, height, background } = project.settings;
  ctx.save();
  if (opts.view) ctx.setTransform(...opts.view);
  if (opts.drawBackground !== false && background !== 'transparent') {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
  }
  for (const f of opts.onionFrames ?? []) drawLayers(ctx, project, f, 0.2);
  const shutter = opts.motionBlur ? project.settings.motionBlur ?? 0 : 0;
  const pose = shutter > 0 && opts.frame !== null ? drawBlurred(ctx, project, opts.frame, shutter, !!opts.camera) : drawLayers(ctx, project, opts.frame, 1, opts.frame, !!opts.camera);

  if (opts.selectedLayerId) {
    const layer = project.layers.find((l) => l.id === opts.selectedLayerId);
    const asset = layer && project.assets[layer.assetId];
    if (layer && asset) {
      const m = layerTransform(project, layer.id, pose);
      ctx.save();
      ctx.transform(...m);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2 / Math.hypot(opts.view?.[0] ?? 1, opts.view?.[1] ?? 0);
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(0, 0, asset.width, asset.height);
      ctx.restore();
    }
  }

  if (opts.showBones) {
    const scale = Math.hypot(opts.view?.[0] ?? 1, opts.view?.[1] ?? 0);
    for (const bone of project.bones) {
      const m = pose.get(bone.id);
      if (!m) continue;
      const len = boneLength(bone);
      const w = Math.max(4 / scale, len * 0.12);
      const [hx, hy] = apply(m, 0, 0);
      const [tx, ty] = apply(m, len, 0);
      const [ax, ay] = apply(m, len * 0.2, w);
      const [bx, by] = apply(m, len * 0.2, -w);
      const sel = bone.id === opts.selectedBoneId;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(ax, ay);
      ctx.lineTo(tx, ty);
      ctx.lineTo(bx, by);
      ctx.closePath();
      ctx.fillStyle = sel ? 'rgba(234,88,12,0.55)' : 'rgba(37,99,235,0.35)';
      ctx.strokeStyle = sel ? '#c2410c' : '#1d4ed8';
      ctx.lineWidth = 1.5 / scale;
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(hx, hy, 5 / scale, 0, Math.PI * 2);
      ctx.fillStyle = sel ? '#c2410c' : '#1d4ed8';
      ctx.fill();
    }
  }
  ctx.restore();
}
