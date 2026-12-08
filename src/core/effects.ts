import type { Project } from './types';

/**
 * Effets procéduraux (pluie, poussière, explosion, eau, vent), dessinés en aplats
 * cernés pour s'accorder au style cut-out. Chaque effet est déterministe :
 * même projet, même image = même rendu (indispensable pour l'export).
 */

export type EffectKind = 'rain' | 'dust' | 'explosion' | 'water' | 'wind';

export interface Effect {
  id: string;
  name: string;
  kind: EffectKind;
  /** Zone (pluie, eau, vent) ou point d'origine (poussière, explosion : x,y = centre). */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Image de départ et de fin (incluses). */
  start: number;
  end: number;
  /** Devant les personnages (sinon derrière). */
  front: boolean;
  seed: number;
  /** Intensité générale 0..1. */
  intensity: number;
  /** Direction en degrés (pluie, vent). 0 = vers la droite, 90 = vers le bas. */
  angle: number;
  /** Vitesse ou taille relative 0..1. */
  scale: number;
  color: string;
}

export const EFFECT_LABELS: Record<EffectKind, string> = {
  rain: 'Pluie',
  dust: 'Poussière (impact)',
  explosion: 'Explosion',
  water: 'Eau (vagues)',
  wind: 'Vent',
};

export function defaultEffect(kind: EffectKind, id: string, project: Project, frame: number): Effect {
  const { width: W, height: H, durationFrames } = project.settings;
  const base = { id, kind, name: EFFECT_LABELS[kind], seed: Math.floor(Math.random() * 1e6), front: true, intensity: 0.6, angle: 0, scale: 0.5 };
  switch (kind) {
    case 'rain':
      return { ...base, x: 0, y: 0, width: W, height: H, start: 0, end: durationFrames - 1, angle: 100, color: '#9cc3e6' };
    case 'water':
      return { ...base, front: true, x: 0, y: Math.round(H * 0.75), width: W, height: Math.round(H * 0.25), start: 0, end: durationFrames - 1, color: '#1f7fbf' };
    case 'wind':
      return { ...base, x: 0, y: 0, width: W, height: H, start: 0, end: durationFrames - 1, angle: 0, color: '#ffffff' };
    case 'dust':
      return { ...base, x: Math.round(W / 2), y: Math.round(H * 0.8), width: 0, height: 0, start: frame, end: Math.min(durationFrames - 1, frame + 36), color: '#c8a77a' };
    case 'explosion':
      return { ...base, x: Math.round(W / 2), y: Math.round(H / 2), width: 0, height: 0, start: frame, end: Math.min(durationFrames - 1, frame + 48), color: '#f59e0b', intensity: 0.8 };
  }
}

// --- hasard déterministe -----------------------------------------------------
export function rand(seed: number, i: number, k: number): number {
  let h = (seed * 374761393 + i * 668265263 + k * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;
const DEG = Math.PI / 180;
const OUTLINE = 'rgba(30,20,10,0.85)';

export function effectActive(e: Effect, frame: number) {
  return frame >= e.start && frame <= e.end;
}

/** Boîte englobante (pour la sélection à la souris). */
export function effectBounds(e: Effect): { x: number; y: number; w: number; h: number } {
  if (e.kind === 'dust' || e.kind === 'explosion') {
    const r = e.kind === 'explosion' ? 80 + 220 * e.scale : 40 + 140 * e.scale;
    return { x: e.x - r, y: e.y - r, w: 2 * r, h: 2 * r };
  }
  return { x: e.x, y: e.y, w: e.width, h: e.height };
}

export function drawEffect(ctx: CanvasRenderingContext2D, e: Effect, frame: number, fps: number) {
  if (!effectActive(e, frame)) return;
  const t = (frame - e.start) / fps;
  ctx.save();
  switch (e.kind) {
    case 'rain':
      drawRain(ctx, e, t);
      break;
    case 'dust':
      drawDust(ctx, e, t);
      break;
    case 'explosion':
      drawExplosion(ctx, e, t);
      break;
    case 'water':
      drawWater(ctx, e, t);
      break;
    case 'wind':
      drawWindStreaks(ctx, e, t);
      break;
  }
  ctx.restore();
}

// --- pluie -------------------------------------------------------------------
function drawRain(ctx: CanvasRenderingContext2D, e: Effect, t: number) {
  const { x, y, width: w, height: h } = e;
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const n = Math.round(30 + e.intensity * 600 * Math.max(0.2, (w * h) / (1280 * 720)));
  const a = e.angle * DEG;
  const dx = Math.cos(a);
  const dy = Math.max(0.2, Math.sin(a));
  const slope = dx / dy;
  const speed = 600 + e.scale * 1400; // px/s
  const len = 12 + e.scale * 30;
  ctx.strokeStyle = e.color;
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const depth = 0.5 + rand(e.seed, i, 3) * 0.5; // gouttes proches plus grosses et rapides
    const v = speed * depth;
    const travel = rand(e.seed, i, 1) * h + v * t;
    const yy = mod(travel, h);
    const x0 = x - slope * h + rand(e.seed, i, 2) * (w + Math.abs(slope) * h * 2);
    const px = x0 + slope * yy;
    ctx.globalAlpha = 0.35 + 0.5 * depth;
    ctx.lineWidth = 1 + depth * 1.5;
    ctx.beginPath();
    ctx.moveTo(px, y + yy);
    ctx.lineTo(px - slope * len * depth, y + yy - len * depth);
    ctx.stroke();
    // éclaboussure au sol
    const age = yy / v;
    if (depth > 0.75 && age < 0.25 && travel > h) {
      const hx = x0 + slope * h;
      const r = 3 + age * 60;
      ctx.globalAlpha = (1 - age / 0.25) * 0.8;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(hx, y + h - 4, r, r * 0.3, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

// --- poussière ---------------------------------------------------------------
function drawDust(ctx: CanvasRenderingContext2D, e: Effect, t: number) {
  const n = Math.round(8 + e.intensity * 30);
  const reach = 60 + e.scale * 200;
  for (let i = 0; i < n; i++) {
    const life = 0.6 + rand(e.seed, i, 1) * 0.9;
    const age = t - rand(e.seed, i, 2) * 0.12;
    if (age < 0 || age > life) continue;
    const k = age / life;
    const side = rand(e.seed, i, 3) < 0.5 ? -1 : 1;
    const dist = reach * (0.3 + 0.7 * rand(e.seed, i, 4)) * (1 - Math.pow(1 - k, 3)); // décélère
    const lift = (10 + 50 * rand(e.seed, i, 5)) * k + 8 * Math.sin(k * Math.PI);
    const px = e.x + side * dist;
    const py = e.y - lift;
    const r = (6 + 20 * e.scale * rand(e.seed, i, 6)) * (0.5 + 1.2 * k);
    ctx.globalAlpha = (1 - k) * (0.55 + 0.35 * e.intensity);
    ctx.fillStyle = e.color;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha *= 0.5;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

// --- explosion ---------------------------------------------------------------
function drawExplosion(ctx: CanvasRenderingContext2D, e: Effect, t: number) {
  const S = 60 + e.scale * 200;
  const { x, y } = e;
  // éclair
  if (t < 0.12) {
    ctx.globalAlpha = 1 - t / 0.12;
    ctx.fillStyle = '#fffbe6';
    ctx.beginPath();
    ctx.arc(x, y, S * (0.6 + t * 4), 0, Math.PI * 2);
    ctx.fill();
  }
  // onde de choc
  if (t < 0.5) {
    ctx.globalAlpha = (1 - t / 0.5) * 0.8;
    ctx.strokeStyle = '#fff7d6';
    ctx.lineWidth = 6 * (1 - t / 0.5) + 1;
    ctx.beginPath();
    ctx.arc(x, y, S * (0.4 + t * 4), 0, Math.PI * 2);
    ctx.stroke();
  }
  // fumée (s'élève et grossit)
  const smoke = Math.round(10 + 14 * e.intensity);
  for (let i = 0; i < smoke; i++) {
    const delay = 0.15 + rand(e.seed, i, 10) * 0.25;
    const age = t - delay;
    const life = 1.2 + rand(e.seed, i, 11) * 1.0;
    if (age < 0 || age > life) continue;
    const k = age / life;
    const ang = rand(e.seed, i, 12) * Math.PI * 2;
    const d = S * 0.8 * rand(e.seed, i, 13) * (0.5 + k);
    const px = x + Math.cos(ang) * d;
    const py = y + Math.sin(ang) * d * 0.6 - S * 0.9 * k;
    const r = S * (0.18 + 0.2 * rand(e.seed, i, 14)) * (0.7 + k);
    const g = Math.round(110 - 50 * rand(e.seed, i, 15));
    ctx.globalAlpha = (1 - k) * 0.85;
    ctx.fillStyle = `rgb(${g},${g - 5},${g - 10})`;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  // boule de feu : jaune -> orange -> rouge, gonfle puis se résorbe
  const fire = Math.round(8 + 10 * e.intensity);
  const fireLife = 0.55;
  if (t < fireLife) {
    const k = t / fireLife;
    const grow = Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.5) * (1 - Math.max(0, k - 0.6) / 0.4);
    const palette = ['#fff3b0', e.color, '#ea580c', '#b91c1c'];
    for (let layer = 3; layer >= 0; layer--) {
      ctx.fillStyle = palette[layer];
      ctx.globalAlpha = 1;
      for (let i = 0; i < fire; i++) {
        const ang = (i / fire) * Math.PI * 2 + rand(e.seed, i, 20);
        const d = S * 0.35 * (0.4 + rand(e.seed, i, 21) * 0.6) * grow;
        const r = S * (0.12 + 0.1 * layer) * (0.6 + 0.6 * rand(e.seed, i, 22)) * grow;
        ctx.beginPath();
        ctx.arc(x + Math.cos(ang) * d, y + Math.sin(ang) * d - S * 0.2 * k, Math.max(0, r * (1 - layer * 0.18)), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // étincelles et débris (gravité)
  const sparks = Math.round(10 + 30 * e.intensity);
  for (let i = 0; i < sparks; i++) {
    const life = 0.5 + rand(e.seed, i, 30) * 0.7;
    if (t > life) continue;
    const ang = -Math.PI * rand(e.seed, i, 31) - 0.1;
    const v = S * (3 + 4 * rand(e.seed, i, 32));
    const px = x + Math.cos(ang) * v * t;
    const py = y + Math.sin(ang) * v * t + 0.5 * 900 * t * t;
    const vx = Math.cos(ang) * v;
    const vy = Math.sin(ang) * v + 900 * t;
    const sp = Math.hypot(vx, vy) || 1;
    ctx.globalAlpha = 1 - t / life;
    ctx.strokeStyle = i % 3 ? '#fde047' : '#fb923c';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px - (vx / sp) * 14, py - (vy / sp) * 14);
    ctx.stroke();
  }
}

// --- eau ---------------------------------------------------------------------
export function waterSurface(e: Effect, px: number, t: number): number {
  const amp = 4 + e.intensity * 22;
  const wl = 120 + e.scale * 360;
  const sp = 40 + e.scale * 80;
  const ph = rand(e.seed, 0, 1) * 10;
  return (
    e.y +
    amp * Math.sin(((px + sp * t) / wl) * Math.PI * 2 + ph) * 0.65 +
    amp * 0.35 * Math.sin(((px - sp * 0.6 * t) / (wl * 0.47)) * Math.PI * 2 + ph * 2)
  );
}

function drawWater(ctx: CanvasRenderingContext2D, e: Effect, t: number) {
  const { x, width: w, height: h } = e;
  const bottom = e.y + h;
  const step = 8;
  const surf: [number, number][] = [];
  for (let px = x; px <= x + w + step; px += step) surf.push([px, waterSurface(e, px, t)]);
  // corps de l'eau avec dégradé
  const g = ctx.createLinearGradient(0, e.y, 0, bottom);
  g.addColorStop(0, e.color);
  g.addColorStop(1, shade(e.color, -0.45));
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x, bottom);
  for (const [px, py] of surf) ctx.lineTo(px, py);
  ctx.lineTo(x + w, bottom);
  ctx.closePath();
  ctx.fill();
  // ligne de surface cernée + écume claire
  ctx.globalAlpha = 1;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3;
  ctx.beginPath();
  surf.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  surf.forEach(([px, py], i) => (i ? ctx.lineTo(px, py + 5) : ctx.moveTo(px, py + 5)));
  ctx.stroke();
  // reflets qui dérivent
  const n = Math.round(6 + e.intensity * 18 * (w / 1280));
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const depth = 0.2 + rand(e.seed, i, 41) * 0.75;
    const len = 14 + 30 * rand(e.seed, i, 42);
    const px = x + mod(rand(e.seed, i, 40) * w + t * (20 + 40 * e.scale) * (i % 2 ? 1 : -0.6), w);
    const py = waterSurface(e, px, t) + 14 + depth * (h - 24);
    if (py > bottom - 4) continue;
    ctx.globalAlpha = 0.3 + 0.5 * Math.abs(Math.sin(t * 2 + i));
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + len, py);
    ctx.stroke();
  }
}

// --- vent (traits visibles) ----------------------------------------------------
function drawWindStreaks(ctx: CanvasRenderingContext2D, e: Effect, t: number) {
  const { x, y, width: w, height: h } = e;
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const a = e.angle * DEG;
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  const speed = 400 + e.scale * 900;
  const n = Math.round(3 + e.intensity * 14);
  const span = w + h + 600;
  ctx.strokeStyle = e.color;
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const cycle = span / speed;
    const phase = rand(e.seed, i, 51) * cycle;
    const s = mod(t + phase, cycle) * speed - 300; // position le long du vent
    const lateral = rand(e.seed, i, 52) * (w + h) - h / 2;
    const cx = x + w / 2 + ux * (s - span / 2 + 300) - uy * lateral;
    const cy = y + h / 2 + uy * (s - span / 2 + 300) + ux * lateral;
    const len = 80 + 160 * rand(e.seed, i, 53);
    const wob = 10 + 14 * rand(e.seed, i, 54);
    ctx.globalAlpha = 0.45 + 0.5 * e.intensity;
    ctx.lineWidth = 2.5 + 2 * rand(e.seed, i, 55);
    ctx.beginPath();
    for (let k = 0; k <= 12; k++) {
      const q = k / 12;
      const along = -len * q;
      const off = Math.sin(q * Math.PI * 2 + t * 6 + i) * wob * q;
      const px = cx + ux * along - uy * off;
      const py = cy + uy * along + ux * off;
      if (k) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    }
    // petite boucle en tête, signature des traits de vent cartoon
    ctx.stroke();
    if (i % 3 === 0) {
      ctx.beginPath();
      ctx.arc(cx - uy * 8, cy + ux * 8, 8, a - Math.PI / 2, a + Math.PI * 1.2);
      ctx.stroke();
    }
  }
}

/**
 * Force du vent à une image : somme des effets « vent » actifs, avec rafales.
 * Renvoie un vecteur (fx, fy) d'intensité 0..~1.5.
 */
export function windAt(project: Project, frame: number): { fx: number; fy: number } {
  let fx = 0;
  let fy = 0;
  for (const e of project.effects ?? []) {
    if (e.kind !== 'wind' || !effectActive(e, frame)) continue;
    const t = frame / project.settings.fps;
    const ph = rand(e.seed, 0, 99) * 10;
    const gust = 0.65 + 0.25 * Math.sin(t * 2.1 + ph) + 0.15 * Math.sin(t * 5.3 + ph * 2);
    // montée progressive sur 0,3 s pour éviter un à-coup
    const ramp = Math.min(1, (frame - e.start) / (0.3 * project.settings.fps));
    fx += Math.cos(e.angle * DEG) * e.intensity * gust * ramp;
    fy += Math.sin(e.angle * DEG) * e.intensity * gust * ramp;
  }
  return { fx, fy };
}

function shade(hex: string, k: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c + (k < 0 ? c * k : (255 - c) * k))));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
