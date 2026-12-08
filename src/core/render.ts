import { getImage } from './images';
import { apply, type Mat } from './math2d';
import { boneLength, computePose, layerTransform } from './rig';
import type { Project } from './types';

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
}

export function drawLayers(ctx: CanvasRenderingContext2D, project: Project, frame: number | null, alpha = 1) {
  const pose = computePose(project, frame);
  for (const layer of project.layers) {
    if (!layer.visible) continue;
    const asset = project.assets[layer.assetId];
    const img = asset && getImage(asset);
    if (!img) continue;
    const m = layerTransform(project, layer.id, pose);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.transform(...m);
    ctx.drawImage(img, 0, 0);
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
  const pose = drawLayers(ctx, project, opts.frame);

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
