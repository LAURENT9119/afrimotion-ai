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

/**
 * Démo visage : expressions par déplacement d'os (sourcils, paupières) et dessins de
 * remplacement (bouche), plus vent, pluie, explosion et eau.
 */
export function demoEmotions(): Project {
  const p = newProject({ name: 'Démo — émotions et effets', durationFrames: 192, fps: 24, background: '#bfe3f2', motionBlur: 0.4 });

  const body = draw(440, 220, (ctx) => {
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 5;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(40, 220);
    ctx.quadraticCurveTo(40, 40, 220, 30);
    ctx.quadraticCurveTo(400, 40, 400, 220);
    ctx.closePath();
    ctx.clip();
    wax(ctx, 440, 220);
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(40, 220);
    ctx.quadraticCurveTo(40, 40, 220, 30);
    ctx.quadraticCurveTo(400, 40, 400, 220);
    ctx.stroke();
    ctx.fillStyle = SKIN;
    ctx.beginPath();
    ctx.moveTo(185, 0);
    ctx.lineTo(255, 0);
    ctx.lineTo(250, 45);
    ctx.quadraticCurveTo(220, 60, 190, 45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }, 'emo_body', 'Buste');

  const head = draw(300, 340, (ctx) => {
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 5;
    ctx.fillStyle = SKIN;
    // oreilles
    ctx.beginPath();
    ctx.ellipse(28, 185, 22, 32, 0, 0, Math.PI * 2);
    ctx.ellipse(272, 185, 22, 32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // visage
    ctx.beginPath();
    ctx.ellipse(150, 190, 120, 140, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // nez
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(150, 190);
    ctx.quadraticCurveTo(135, 225, 150, 232);
    ctx.quadraticCurveTo(165, 236, 172, 226);
    ctx.stroke();
    // joues
    ctx.fillStyle = 'rgba(200,70,60,0.25)';
    ctx.beginPath();
    ctx.ellipse(75, 235, 24, 14, 0, 0, Math.PI * 2);
    ctx.ellipse(225, 235, 24, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    // foulard (gele) sur le haut de la tête
    const wrap = () => {
      ctx.beginPath();
      ctx.moveTo(20, 130);
      ctx.bezierCurveTo(10, 10, 290, 10, 280, 130);
      ctx.quadraticCurveTo(150, 95, 20, 130);
      ctx.closePath();
    };
    ctx.save();
    wrap();
    ctx.clip();
    wax(ctx, 300, 340);
    ctx.restore();
    ctx.lineWidth = 5;
    ctx.strokeStyle = LINE;
    wrap();
    ctx.stroke();
  }, 'emo_head', 'Tête');

  const eye = (id: string) =>
    draw(64, 52, (ctx) => {
      ctx.strokeStyle = LINE;
      ctx.lineWidth = 4;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.ellipse(32, 26, 28, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#3b1f0f';
      ctx.beginPath();
      ctx.arc(34, 27, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#111';
      ctx.beginPath();
      ctx.arc(34, 27, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(38, 22, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }, id, 'Œil');

  const brow = (id: string, flip: boolean) =>
    draw(90, 26, (ctx) => {
      if (flip) {
        ctx.translate(90, 0);
        ctx.scale(-1, 1);
      }
      ctx.fillStyle = '#1a0f08';
      ctx.beginPath();
      ctx.moveTo(4, 18);
      ctx.quadraticCurveTo(40, 0, 86, 10);
      ctx.lineTo(84, 20);
      ctx.quadraticCurveTo(40, 12, 6, 24);
      ctx.closePath();
      ctx.fill();
    }, id, 'Sourcil');

  const mouth = (id: string, name: string, paint: (c: CanvasRenderingContext2D) => void) =>
    draw(130, 70, (ctx) => {
      ctx.strokeStyle = LINE;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      paint(ctx);
    }, id, name);
  const lips = '#5a1e1e';
  const mouths = [
    mouth('m_neutre', 'Bouche neutre', (c) => {
      c.beginPath();
      c.moveTo(35, 35);
      c.quadraticCurveTo(65, 40, 95, 35);
      c.stroke();
    }),
    mouth('m_joie', 'Bouche joie', (c) => {
      c.fillStyle = lips;
      c.beginPath();
      c.moveTo(15, 22);
      c.quadraticCurveTo(65, 30, 115, 22);
      c.quadraticCurveTo(100, 66, 65, 66);
      c.quadraticCurveTo(30, 66, 15, 22);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = '#fff';
      c.beginPath();
      c.moveTo(24, 27);
      c.quadraticCurveTo(65, 34, 106, 27);
      c.lineTo(102, 38);
      c.quadraticCurveTo(65, 44, 28, 38);
      c.closePath();
      c.fill();
    }),
    mouth('m_triste', 'Bouche triste', (c) => {
      c.beginPath();
      c.moveTo(30, 50);
      c.quadraticCurveTo(65, 22, 100, 50);
      c.stroke();
    }),
    mouth('m_surprise', 'Bouche surprise', (c) => {
      c.fillStyle = lips;
      c.beginPath();
      c.ellipse(65, 38, 20, 27, 0, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }),
    mouth('m_colere', 'Bouche colère', (c) => {
      c.fillStyle = '#fff';
      c.beginPath();
      c.rect(28, 26, 74, 22);
      c.fill();
      c.stroke();
      c.lineWidth = 2.5;
      c.beginPath();
      for (let x = 40; x < 100; x += 12) {
        c.moveTo(x, 26);
        c.lineTo(x, 48);
      }
      c.moveTo(28, 37);
      c.lineTo(102, 37);
      c.stroke();
    }),
    mouth('m_peur', 'Bouche peur', (c) => {
      c.beginPath();
      c.moveTo(25, 40);
      for (let i = 0; i <= 8; i++) c.lineTo(25 + i * 10, i % 2 ? 32 : 44);
      c.stroke();
    }),
    // bouches phonétiques pour la synchro labiale
    mouth('m_entrouverte', 'Bouche entrouverte', (c) => {
      c.fillStyle = lips;
      c.beginPath();
      c.moveTo(35, 33);
      c.quadraticCurveTo(65, 28, 95, 33);
      c.quadraticCurveTo(65, 48, 35, 33);
      c.closePath();
      c.fill();
      c.stroke();
    }),
    mouth('m_a', 'Bouche ouverte (a)', (c) => {
      c.fillStyle = lips;
      c.beginPath();
      c.moveTo(28, 24);
      c.quadraticCurveTo(65, 18, 102, 24);
      c.quadraticCurveTo(95, 66, 65, 66);
      c.quadraticCurveTo(35, 66, 28, 24);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = '#c2410c';
      c.beginPath();
      c.ellipse(65, 56, 18, 7, 0, 0, Math.PI * 2);
      c.fill();
    }),
    mouth('m_i', 'Bouche étirée (i)', (c) => {
      c.fillStyle = lips;
      c.beginPath();
      c.moveTo(18, 32);
      c.quadraticCurveTo(65, 24, 112, 32);
      c.quadraticCurveTo(65, 50, 18, 32);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = '#fff';
      c.fillRect(34, 29, 62, 5);
    }),
    mouth('m_o', 'Bouche O', (c) => {
      c.fillStyle = lips;
      c.beginPath();
      c.ellipse(65, 36, 15, 19, 0, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }),
    mouth('m_m', 'Bouche fermée (m)', (c) => {
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(40, 36);
      c.quadraticCurveTo(65, 32, 90, 36);
      c.stroke();
    }),
  ];

  const tail = draw(40, 150, (ctx) => {
    const shape = () => {
      ctx.beginPath();
      ctx.moveTo(6, 4);
      ctx.lineTo(34, 4);
      ctx.lineTo(30, 146);
      ctx.lineTo(18, 136);
      ctx.lineTo(10, 146);
      ctx.closePath();
    };
    ctx.save();
    shape();
    ctx.clip();
    wax(ctx, 40, 150);
    ctx.restore();
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 4;
    shape();
    ctx.stroke();
  }, 'emo_tail', 'Pan du foulard');

  for (const a of [body, head, eye('emo_eye_l'), eye('emo_eye_r'), brow('emo_brow_l', false), brow('emo_brow_r', true), tail, ...mouths]) p.assets[a.id] = a;

  p.bones = [
    { id: 'E_body', name: 'Buste', parentId: null, headX: 640, headY: 715, tailX: 640, tailY: 540 },
    { id: 'E_head', name: 'Tête', parentId: 'E_body', headX: 640, headY: 500, tailX: 640, tailY: 200 },
    { id: 'E_eye_l', name: 'Œil gauche', parentId: 'E_head', headX: 560, headY: 330, tailX: 620, tailY: 330 },
    { id: 'E_eye_r', name: 'Œil droit', parentId: 'E_head', headX: 660, headY: 330, tailX: 720, tailY: 330 },
    { id: 'E_brow_l', name: 'Sourcil gauche', parentId: 'E_head', headX: 548, headY: 290, tailX: 632, tailY: 290 },
    { id: 'E_brow_r', name: 'Sourcil droit', parentId: 'E_head', headX: 732, headY: 290, tailX: 648, tailY: 290 },
    { id: 'E_mouth', name: 'Bouche', parentId: 'E_head', headX: 585, headY: 418, tailX: 695, tailY: 418 },
    { id: 'E_tail1', name: 'Foulard 1', parentId: 'E_head', headX: 770, headY: 222, tailX: 778, tailY: 290, spring: { stiffness: 0.3, damping: 0.25 } },
    { id: 'E_tail2', name: 'Foulard 2', parentId: 'E_tail1', headX: 778, headY: 290, tailX: 786, tailY: 362, spring: { stiffness: 0.25, damping: 0.2 } },
  ];
  for (const b of p.bones) p.tracks[b.id] = emptyTracks();

  p.layers = [
    { id: 'EL_tail', name: 'Pan du foulard', assetId: tail.id, x: 756, y: 218, boneId: 'E_tail1', visible: true, deform: 'mesh', meshBones: ['E_tail1', 'E_tail2'] },
    { id: 'EL_body', name: 'Buste', assetId: body.id, x: 420, y: 500, boneId: 'E_body', visible: true },
    { id: 'EL_head', name: 'Tête', assetId: head.id, x: 490, y: 160, boneId: 'E_head', visible: true },
    { id: 'EL_eye_l', name: 'Œil gauche', assetId: 'emo_eye_l', x: 558, y: 304, boneId: 'E_eye_l', visible: true },
    { id: 'EL_eye_r', name: 'Œil droit', assetId: 'emo_eye_r', x: 658, y: 304, boneId: 'E_eye_r', visible: true },
    { id: 'EL_brow_l', name: 'Sourcil gauche', assetId: 'emo_brow_l', x: 545, y: 276, boneId: 'E_brow_l', visible: true },
    { id: 'EL_brow_r', name: 'Sourcil droit', assetId: 'emo_brow_r', x: 645, y: 276, boneId: 'E_brow_r', visible: true },
    {
      id: 'EL_mouth', name: 'Bouche', assetId: mouths[0].id, x: 575, y: 383, boneId: 'E_mouth', visible: true,
      drawings: mouths.map((m) => m.id), drawingKeys: [],
    },
  ];

  // bibliothèque d'émotions (valeurs d'os + dessin de bouche)
  const face = (o: { bl?: [number, number]; br?: [number, number]; eye?: number; eyeW?: number; mouth: number; mw?: number; my?: number }) => ({
    E_head: {},
    E_brow_l: { rotation: o.bl?.[0] ?? 0, ty: o.bl?.[1] ?? 0 },
    E_brow_r: { rotation: o.br?.[0] ?? 0, ty: o.br?.[1] ?? 0 },
    E_eye_l: { scaleY: o.eye ?? 1, scaleX: o.eyeW ?? 1 },
    E_eye_r: { scaleY: o.eye ?? 1, scaleX: o.eyeW ?? 1 },
    E_mouth: { scaleX: o.mw ?? 1, ty: o.my ?? 0 },
  });
  const emotions: [string, ReturnType<typeof face>, number][] = [
    ['Neutre', face({ mouth: 0 }), 0],
    ['Joie', face({ bl: [-4, -8], br: [4, -8], eye: 0.7, mouth: 1, mw: 1.1, my: -2 }), 1],
    ['Surprise', face({ bl: [0, -22], br: [0, -22], eye: 1.25, eyeW: 1.08, mouth: 3, my: 6 }), 3],
    ['Tristesse', face({ bl: [-16, -6], br: [16, -6], eye: 0.8, mouth: 2, mw: 0.9 }), 2],
    ['Colère', face({ bl: [20, 6], br: [-20, 6], eye: 0.65, mouth: 4 }), 4],
    ['Peur', face({ bl: [-14, -16], br: [14, -16], eye: 1.2, mouth: 5, mw: 0.85 }), 5],
  ];
  p.poses = emotions.map(([name, bones, m]) => ({ id: `pose_${name}`, name, bones, drawings: { EL_mouth: m } }));

  const k = (frame: number, value: number, interp: Keyframe['interp'] = 'ease'): Keyframe => ({ frame, value, interp });
  // enchaînement : chaque émotion tient ~1 s, transition avec dépassement
  const seq: [number, string, Keyframe['interp']][] = [
    [0, 'Neutre', 'ease'], [20, 'Neutre', 'overshoot'], [28, 'Joie', 'ease'], [50, 'Joie', 'anticipation-overshoot'], [56, 'Surprise', 'ease'],
    [76, 'Surprise', 'ease'], [86, 'Tristesse', 'ease'], [112, 'Tristesse', 'anticipation'], [118, 'Colère', 'ease'], [140, 'Colère', 'ease'],
    [148, 'Peur', 'ease'], [168, 'Peur', 'overshoot'], [176, 'Joie', 'ease'],
  ];
  for (const [frame, name, interp] of seq) {
    const pose = p.poses.find((x) => x.name === name)!;
    for (const [bid, vals] of Object.entries(pose.bones))
      for (const [prop, v] of Object.entries(vals)) p.tracks[bid][prop as TrackProp] = setKey(p.tracks[bid][prop as TrackProp], frame, v as number, interp);
    p.layers[7].drawingKeys = setKey(p.layers[7].drawingKeys!, frame, pose.drawings.EL_mouth, 'constant');
  }
  // clignements (sauf pendant la surprise et la peur, où les yeux restent grands ouverts)
  for (const f of [12, 40, 100, 132, 184]) {
    for (const e of ['E_eye_l', 'E_eye_r']) {
      const base = evaluateAt(p.tracks[e].scaleY, f);
      p.tracks[e].scaleY = setKey(p.tracks[e].scaleY, f, base, 'ease-in');
      p.tracks[e].scaleY = setKey(p.tracks[e].scaleY, f + 2, 0.08, 'constant');
      p.tracks[e].scaleY = setKey(p.tracks[e].scaleY, f + 3, 0.08, 'ease-out');
      p.tracks[e].scaleY = setKey(p.tracks[e].scaleY, f + 5, base, 'ease');
    }
  }
  // la tête vit avec l'émotion : sursaut, affaissement, tremblement
  p.tracks.E_head.rotation = [k(0, 0), k(28, -4, 'overshoot'), k(56, 3, 'elastic'), k(76, 0), k(90, 6), k(112, 6, 'anticipation'), k(120, -3), k(148, 0)];
  for (let f = 150; f < 168; f += 2) p.tracks.E_head.rotation = setKey(p.tracks.E_head.rotation, f, f % 4 ? -2.5 : 2.5, 'linear');
  p.tracks.E_head.rotation = setKey(p.tracks.E_head.rotation, 176, -3, 'overshoot');
  p.tracks.E_head.rotation = setKey(p.tracks.E_head.rotation, 191, 0, 'ease');
  p.tracks.E_head.scaleX = [k(50, 1), k(56, 1.08, 'overshoot'), k(76, 1), k(86, 0.96), k(112, 0.96), k(118, 1.03), k(148, 1)];
  p.tracks.E_body.ty = [k(0, 0), k(56, -10, 'overshoot'), k(76, 0), k(90, 8), k(112, 8), k(120, 0)];
  // respiration du buste
  merge2(p, 'E_body', PRESETS.find((x) => x.id === 'breath')!.build({ start: 0, fps: 24, end: 191, rotation: 0, tx: 0, ty: 0, length: 175 }));

  // effets : mer, vent permanent, pluie pendant la tristesse, explosion derrière pendant la colère, poussière à la peur
  p.effects = [
    { id: 'fx_sea', name: 'Mer', kind: 'water', x: 0, y: 600, width: 1280, height: 120, start: 0, end: 191, front: false, seed: 7, intensity: 0.45, angle: 0, scale: 0.5, color: '#1f7fbf' },
    { id: 'fx_wind', name: 'Vent', kind: 'wind', x: 0, y: 0, width: 1280, height: 720, start: 0, end: 191, front: true, seed: 3, intensity: 0.5, angle: 0, scale: 0.4, color: '#ffffff' },
    { id: 'fx_rain', name: 'Pluie', kind: 'rain', x: 0, y: 0, width: 1280, height: 720, start: 84, end: 117, front: true, seed: 11, intensity: 0.7, angle: 105, scale: 0.6, color: '#dbeafe' },
    { id: 'fx_boom', name: 'Explosion', kind: 'explosion', x: 300, y: 330, width: 0, height: 0, start: 118, end: 160, front: false, seed: 5, intensity: 0.9, angle: 0, scale: 0.6, color: '#f59e0b' },
    { id: 'fx_dust', name: 'Poussière', kind: 'dust', x: 640, y: 700, width: 0, height: 0, start: 148, end: 180, front: true, seed: 9, intensity: 0.7, angle: 0, scale: 0.7, color: '#c8a77a' },
  ];
  return p;
}

function evaluateAt(keys: Keyframe[], frame: number) {
  if (!keys.length) return 1;
  let v = keys[0].value;
  for (const kk of keys) if (kk.frame <= frame) v = kk.value;
  return v;
}

function merge2(p: Project, boneId: string, keys: { prop: TrackProp; frame: number; value: number; interp: Keyframe['interp'] }[]) {
  for (const key of keys) p.tracks[boneId][key.prop] = setKey(p.tracks[boneId][key.prop], key.frame, key.value, key.interp);
}
