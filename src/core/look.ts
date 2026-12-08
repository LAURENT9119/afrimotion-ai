import type { LayerLook } from './types';

/**
 * Lumière d'un calque (fondre un personnage découpé dans la lumière du décor) :
 * teinte ambiante multipliée, liseré de lumière du côté de la source, ombre portée au sol.
 * Le calque est d'abord rendu dans une image hors écran, puis composé.
 */
export const DEFAULT_LOOK: LayerLook = {
  tint: '#ffb070',
  tintAmount: 0,
  rimColor: '#ffd28a',
  rimWidth: 0,
  rimAngle: -30,
  shadow: 0,
  shadowGround: 0,
  shadowLength: 0.35,
  shadowSkew: -0.6,
  shadowBlur: 6,
};

export function lookActive(l?: LayerLook): l is LayerLook {
  return !!l && (l.tintAmount > 0 || l.rimWidth > 0 || l.shadow > 0 || (l.toneAmount ?? 0) > 0);
}

const pool: HTMLCanvasElement[] = [];
function scratch(i: number, w: number, h: number) {
  pool[i] ??= document.createElement('canvas');
  const c = pool[i];
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  const ctx = c.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.filter = 'none';
  ctx.clearRect(0, 0, w, h);
  return { c, ctx };
}

/** Dessine `draw` (qui peint le calque avec la transformation courante) avec lumière et ombre. */
export function drawWithLook(ctx: CanvasRenderingContext2D, look: LayerLook, draw: (c: CanvasRenderingContext2D) => void, opacity = 1) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const t = ctx.getTransform();
  const scale = Math.hypot(t.a, t.b) || 1;
  const { c: layer, ctx: lctx } = scratch(0, W, H);
  lctx.setTransform(t);
  draw(lctx);
  lctx.setTransform(1, 0, 0, 1, 0, 0);

  // ombre portée : silhouette noire rabattue sur le sol, floue
  if (look.shadow > 0) {
    const { c: sh, ctx: sctx } = scratch(1, W, H);
    sctx.drawImage(layer, 0, 0);
    sctx.globalCompositeOperation = 'source-in';
    sctx.fillStyle = '#000';
    sctx.fillRect(0, 0, W, H);
    const gy = t.b * 0 + t.d * look.shadowGround + t.f; // ligne du sol à l'écran
    const k = look.shadowLength;
    const s = look.shadowSkew;
    ctx.save();
    ctx.setTransform(1, 0, -s * k, -k, s * k * gy, gy * (1 + k));
    ctx.globalAlpha = look.shadow;
    ctx.filter = `blur(${Math.max(0, look.shadowBlur * scale)}px)`;
    ctx.drawImage(sh, 0, 0);
    ctx.restore();
  }

  // teinte ambiante (produit), limitée au dessin
  if (look.tintAmount > 0) {
    const { c: alpha, ctx: actx } = scratch(2, W, H);
    actx.drawImage(layer, 0, 0);
    lctx.globalCompositeOperation = 'multiply';
    lctx.globalAlpha = look.tintAmount;
    lctx.fillStyle = look.tint;
    lctx.fillRect(0, 0, W, H);
    lctx.globalAlpha = 1;
    lctx.globalCompositeOperation = 'destination-in';
    lctx.drawImage(alpha, 0, 0);
    lctx.globalCompositeOperation = 'source-over';
  }

  // ambiance d'un croquis : carte de dégradé (noir -> sombre, blanc -> clair)
  if ((look.toneAmount ?? 0) > 0 && look.toneDark && look.toneLight) {
    const { c: alpha, ctx: actx } = scratch(2, W, H);
    actx.drawImage(layer, 0, 0);
    const { c: orig, ctx: octx } = scratch(3, W, H);
    octx.drawImage(layer, 0, 0);
    lctx.globalCompositeOperation = 'multiply';
    lctx.fillStyle = look.toneLight;
    lctx.fillRect(0, 0, W, H);
    lctx.globalCompositeOperation = 'screen';
    lctx.fillStyle = look.toneDark;
    lctx.fillRect(0, 0, W, H);
    lctx.globalCompositeOperation = 'destination-in';
    lctx.drawImage(alpha, 0, 0);
    if ((look.toneAmount ?? 1) < 1) {
      // mélange partiel avec le croquis d'origine
      lctx.globalCompositeOperation = 'source-over';
      lctx.globalAlpha = 1 - (look.toneAmount ?? 1);
      lctx.drawImage(orig, 0, 0);
      lctx.globalAlpha = 1;
    }
    lctx.globalCompositeOperation = 'source-over';
  }

  // liseré : bord du dessin tourné vers la lumière
  if (look.rimWidth > 0) {
    const { c: rim, ctx: rctx } = scratch(1, W, H);
    rctx.drawImage(layer, 0, 0);
    rctx.globalCompositeOperation = 'source-in';
    rctx.fillStyle = look.rimColor;
    rctx.fillRect(0, 0, W, H);
    const a = (look.rimAngle * Math.PI) / 180;
    const d = look.rimWidth * scale;
    rctx.globalCompositeOperation = 'destination-out';
    rctx.drawImage(layer, -Math.cos(a) * d, -Math.sin(a) * d);
    rctx.globalCompositeOperation = 'source-over';
    lctx.globalCompositeOperation = 'source-atop';
    lctx.globalAlpha = 0.85;
    lctx.filter = `blur(${Math.max(0.5, d * 0.25)}px)`;
    lctx.drawImage(rim, 0, 0);
    lctx.filter = 'none';
    lctx.globalAlpha = 1;
    lctx.globalCompositeOperation = 'source-over';
  }

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha *= opacity;
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
}

/** Ambiances prêtes pour colorer un storyboard au crayon. */
export const AMBIANCES: Record<string, { label: string; dark: string; light: string; amount: number }> = {
  sepia: { label: 'Sépia (souvenir)', dark: '#2b1a10', light: '#f3e2c3', amount: 1 },
  sunset: { label: 'Coucher de soleil', dark: '#3a1020', light: '#ffd9a0', amount: 1 },
  day: { label: 'Jour', dark: '#23202e', light: '#ffeccc', amount: 0.95 },
  night: { label: 'Nuit', dark: '#060b1f', light: '#9fb6e8', amount: 1 },
  rain: { label: 'Pluie / gris', dark: '#141a20', light: '#c9d3da', amount: 1 },
  romance: { label: 'Rose tendre', dark: '#2a0f1f', light: '#ffd6e0', amount: 0.9 },
  jungle: { label: 'Forêt', dark: '#0c2116', light: '#e3f2c8', amount: 1 },
};
