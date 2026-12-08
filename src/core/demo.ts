import { setKey } from './interpolate';
import { PRESETS } from './presets';
import { emptyTracks, newProject, type Asset, type Keyframe, type Project, type TrackProp } from './types';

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
  const p = newProject({ name: 'Démo — saut et salut', durationFrames: 84, fps: 24, background: '#fdf6e3', motionBlur: 0.5 });

  const body = draw(220, 420, (ctx) => {
    ctx.fillStyle = SKIN;
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 4;
    // jambes
    ctx.fillRect(70, 300, 30, 110);
    ctx.strokeRect(70, 300, 30, 110);
    ctx.fillRect(120, 300, 30, 110);
    ctx.strokeRect(120, 300, 30, 110);
    // tunique en wax
    const tunic = () => {
      ctx.beginPath();
      ctx.moveTo(60, 130);
      ctx.lineTo(160, 130);
      ctx.lineTo(185, 320);
      ctx.lineTo(35, 320);
      ctx.closePath();
    };
    ctx.save();
    tunic();
    ctx.clip();
    wax(ctx, 220, 420);
    ctx.restore();
    tunic();
    ctx.stroke();
    // cou + tête
    ctx.fillStyle = SKIN;
    ctx.fillRect(98, 105, 24, 30);
    ctx.beginPath();
    ctx.ellipse(110, 70, 48, 55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // foulard noué sur la tête
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(110, 40, 54, 34, 0, Math.PI, Math.PI * 2);
    ctx.lineTo(164, 48);
    ctx.lineTo(56, 48);
    ctx.closePath();
    ctx.clip();
    wax(ctx, 220, 420);
    ctx.restore();
    ctx.beginPath();
    ctx.ellipse(110, 40, 54, 34, 0, Math.PI, Math.PI * 2);
    ctx.lineTo(164, 48);
    ctx.lineTo(56, 48);
    ctx.closePath();
    ctx.stroke();
    // visage
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.ellipse(92, 74, 8, 6, 0, 0, Math.PI * 2);
    ctx.ellipse(128, 74, 8, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(93, 75, 3.5, 0, Math.PI * 2);
    ctx.arc(129, 75, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(110, 94, 14, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
  }, 'demo_body', 'Corps');

  // bras d'une seule pièce : manche + avant-bras + main (plié par le maillage)
  const arm = draw(200, 36, (ctx) => {
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 4;
    ctx.fillStyle = SKIN;
    ctx.beginPath();
    ctx.roundRect(4, 6, 172, 24, 12);
    ctx.fill();
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(4, 3, 72, 30, 12);
    ctx.clip();
    wax(ctx, 200, 36);
    ctx.restore();
    ctx.beginPath();
    ctx.roundRect(4, 3, 72, 30, 12);
    ctx.stroke();
    ctx.fillStyle = SKIN;
    ctx.beginPath();
    ctx.arc(182, 18, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }, 'demo_arm', 'Bras');

  // pan du foulard qui pend derrière la tête (mouvement secondaire)
  const tail = draw(34, 130, (ctx) => {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(4, 2);
    ctx.lineTo(30, 2);
    ctx.lineTo(26, 126);
    ctx.lineTo(10, 120);
    ctx.closePath();
    ctx.clip();
    wax(ctx, 34, 130);
    ctx.restore();
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(4, 2);
    ctx.lineTo(30, 2);
    ctx.lineTo(26, 126);
    ctx.lineTo(10, 120);
    ctx.closePath();
    ctx.stroke();
  }, 'demo_tail', 'Pan du foulard');

  for (const a of [body, arm, tail]) p.assets[a.id] = a;

  const bx = 530;
  const by = 180;
  p.layers = [
    { id: 'L_tail', name: 'Pan du foulard', assetId: tail.id, x: 583, y: 212, boneId: 'B_tail1', visible: true, deform: 'mesh', meshBones: ['B_tail1', 'B_tail2'] },
    { id: 'L_body', name: 'Corps', assetId: body.id, x: bx, y: by, boneId: 'B_root', visible: true, deform: 'mesh', meshBones: ['B_root', 'B_head'] },
    { id: 'L_arm', name: 'Bras', assetId: arm.id, x: 676, y: 312, boneId: 'B_upper', visible: true, deform: 'mesh', meshBones: ['B_upper', 'B_fore'] },
  ];
  p.bones = [
    { id: 'B_root', name: 'Bassin', parentId: null, headX: 640, headY: 490, tailX: 640, tailY: 330 },
    { id: 'B_head', name: 'Tête', parentId: 'B_root', headX: 640, headY: 320, tailX: 640, tailY: 200 },
    { id: 'B_upper', name: 'Bras', parentId: 'B_root', headX: 684, headY: 330, tailX: 762, tailY: 330 },
    { id: 'B_fore', name: 'Avant-bras', parentId: 'B_upper', headX: 762, headY: 330, tailX: 858, tailY: 330 },
    { id: 'B_tail1', name: 'Foulard 1', parentId: 'B_head', headX: 600, headY: 216, tailX: 600, tailY: 275, spring: { stiffness: 0.35, damping: 0.3 } },
    { id: 'B_tail2', name: 'Foulard 2', parentId: 'B_tail1', headX: 600, headY: 275, tailX: 600, tailY: 338, spring: { stiffness: 0.3, damping: 0.25 } },
  ];
  for (const b of p.bones) p.tracks[b.id] = emptyTracks();

  const k = (frame: number, value: number, interp: Keyframe['interp'] = 'ease'): Keyframe => ({ frame, value, interp });
  const ctx = (start: number, bone: string) => ({ start, fps: 24, end: 83, rotation: 0, tx: 0, ty: 0, length: bone === 'B_root' ? 90 : 90 });
  const merge = (boneId: string, keys: { prop: TrackProp; frame: number; value: number; interp: Keyframe['interp'] }[]) => {
    for (const key of keys) p.tracks[boneId][key.prop] = setKey(p.tracks[boneId][key.prop], key.frame, key.value, key.interp);
  };

  // 1) saut avec squash & stretch (0 → 1,5 s), puis respiration
  merge('B_root', PRESETS.find((x) => x.id === 'jump')!.build(ctx(2, 'B_root')));
  merge('B_root', PRESETS.find((x) => x.id === 'breath')!.build(ctx(40, 'B_root')));
  // 2) la tête accompagne : se tasse à l'appel, se relève en l'air
  p.tracks.B_head.rotation = [k(0, 0), k(8, 6), k(12, -8, 'overshoot'), k(26, 4, 'ease'), k(36, 0)];
  // 3) bras : suit le saut, puis grand salut avec dépassement ; l'avant-bras balance
  p.tracks.B_upper.rotation = [k(0, 65), k(8, 80, 'anticipation-overshoot'), k(14, 20, 'ease'), k(26, 60, 'ease'), k(40, 70, 'anticipation'), k(48, -55, 'overshoot'), k(72, -55, 'ease'), k(83, 65)];
  p.tracks.B_fore.rotation = [k(0, 15), k(40, 15, 'ease'), k(48, -70, 'ease')];
  merge('B_fore', PRESETS.find((x) => x.id === 'wave')!.build({ ...ctx(50, 'B_fore'), rotation: -55, end: 72 }));
  p.tracks.B_fore.rotation = setKey(p.tracks.B_fore.rotation, 83, 15, 'ease');
  return p;
}
