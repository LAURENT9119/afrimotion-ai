import { emptyTracks, newProject, type Asset, type Project } from './types';

/**
 * Personnage de démonstration dessiné par programme (formes simples, aucun visuel tiers),
 * déjà découpé et riggé : sert à tester la chaîne rig → animation → export.
 */
function draw(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void, id: string, name: string): Asset {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  paint(ctx);
  return { id, name, dataUrl: c.toDataURL('image/png'), width: w, height: h, origin: 'derived' };
}

const SKIN = '#7a4a2a';
const LINE = '#2b1a10';
// motif de pagne / boubou inspiré de wax (géométrique, générique)
function wax(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = '#e8a317';
  ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 18) {
    for (let x = (y / 18) % 2 ? 9 : 0; x < w; x += 18) {
      ctx.fillStyle = '#0f766e';
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
  }
}

export function demoProject(): Project {
  const p = newProject({ name: 'Démo — salutation', durationFrames: 48, fps: 24, background: '#fdf6e3' });

  const body = draw(220, 420, (ctx) => {
    // jambes
    ctx.fillStyle = SKIN;
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 4;
    ctx.fillRect(70, 300, 30, 110);
    ctx.strokeRect(70, 300, 30, 110);
    ctx.fillRect(120, 300, 30, 110);
    ctx.strokeRect(120, 300, 30, 110);
    // tunique
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(60, 130);
    ctx.lineTo(160, 130);
    ctx.lineTo(185, 320);
    ctx.lineTo(35, 320);
    ctx.closePath();
    ctx.clip();
    wax(ctx, 220, 420);
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(60, 130);
    ctx.lineTo(160, 130);
    ctx.lineTo(185, 320);
    ctx.lineTo(35, 320);
    ctx.closePath();
    ctx.stroke();
    // cou + tête
    ctx.fillStyle = SKIN;
    ctx.fillRect(98, 105, 24, 30);
    ctx.beginPath();
    ctx.ellipse(110, 70, 48, 55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // coiffure
    ctx.fillStyle = '#111';
    for (let a = -2.6; a <= -0.5; a += 0.35) {
      ctx.beginPath();
      ctx.arc(110 + Math.cos(a) * 46, 62 + Math.sin(a) * 50, 14, 0, Math.PI * 2);
      ctx.fill();
    }
    // visage
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.ellipse(92, 72, 8, 6, 0, 0, Math.PI * 2);
    ctx.ellipse(128, 72, 8, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(93, 73, 3.5, 0, Math.PI * 2);
    ctx.arc(129, 73, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(110, 92, 14, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
  }, 'demo_body', 'Corps');

  const limb = (id: string, name: string, sleeve: boolean, hand: boolean) =>
    draw(110, 34, (ctx) => {
      ctx.strokeStyle = LINE;
      ctx.lineWidth = 4;
      ctx.fillStyle = SKIN;
      ctx.beginPath();
      ctx.roundRect(4, 5, hand ? 82 : 102, 24, 12);
      ctx.fill();
      ctx.stroke();
      if (sleeve) {
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(4, 3, 60, 28, 12);
        ctx.clip();
        wax(ctx, 110, 34);
        ctx.restore();
        ctx.beginPath();
        ctx.roundRect(4, 3, 60, 28, 12);
        ctx.stroke();
      }
      if (hand) {
        ctx.fillStyle = SKIN;
        ctx.beginPath();
        ctx.arc(90, 17, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }, id, name);

  const upper = limb('demo_upper', 'Bras', true, false);
  const fore = limb('demo_fore', 'Avant-bras', false, true);
  for (const a of [body, upper, fore]) p.assets[a.id] = a;

  // corps centré : origine (530,180)
  const bx = 530;
  const by = 180;
  // épaule droite du personnage (côté droit de l'image)
  const sx = bx + 150;
  const sy = by + 150;
  p.layers = [
    { id: 'L_body', name: 'Corps', assetId: body.id, x: bx, y: by, boneId: 'B_root', visible: true },
    { id: 'L_upper', name: 'Bras', assetId: upper.id, x: sx - 8, y: sy - 17, boneId: 'B_upper', visible: true },
    { id: 'L_fore', name: 'Avant-bras', assetId: fore.id, x: sx + 82, y: sy - 17, boneId: 'B_fore', visible: true },
  ];
  p.bones = [
    { id: 'B_root', name: 'Bassin', parentId: null, headX: bx + 110, headY: by + 310, tailX: bx + 110, tailY: by + 150 },
    { id: 'B_upper', name: 'Bras', parentId: 'B_root', headX: sx, headY: sy, tailX: sx + 90, tailY: sy },
    { id: 'B_fore', name: 'Avant-bras', parentId: 'B_upper', headX: sx + 90, headY: sy, tailX: sx + 175, tailY: sy },
  ];
  // salutation : bras levé, avant-bras qui balance
  p.tracks.B_root = { ...emptyTracks(), rotation: [
    { frame: 0, value: 0, interp: 'ease' },
    { frame: 24, value: -3, interp: 'ease' },
    { frame: 47, value: 0, interp: 'ease' },
  ] };
  p.tracks.B_upper = { ...emptyTracks(), rotation: [
    { frame: 0, value: 60, interp: 'ease' },
    { frame: 10, value: -40, interp: 'ease' },
    { frame: 38, value: -40, interp: 'ease' },
    { frame: 47, value: 60, interp: 'ease' },
  ] };
  p.tracks.B_fore = { ...emptyTracks(), rotation: [
    { frame: 0, value: 20, interp: 'ease' },
    { frame: 10, value: -60, interp: 'ease' },
    { frame: 17, value: -20, interp: 'ease' },
    { frame: 24, value: -60, interp: 'ease' },
    { frame: 31, value: -20, interp: 'ease' },
    { frame: 38, value: -60, interp: 'ease' },
    { frame: 47, value: 20, interp: 'ease' },
  ] };
  return p;
}
