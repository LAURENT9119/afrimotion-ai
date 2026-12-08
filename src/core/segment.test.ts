import { describe, expect, it } from 'vitest';
import { bestMaskIndex, logitsToMask, preprocess, toModelCoords } from './sam';
import { closeMask, combineMasks, connectedComponents, detectPanels, emptyMask, findCaption, floodSelect, maskArea, maskBounds, paintFill } from './segment';

function rgbaImage(w: number, h: number, fill: (x: number, y: number) => [number, number, number, number]) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(fill(x, y), (y * w + x) * 4);
  return d;
}

describe('reconnaissance des formes', () => {
  it('sépare les dessins isolés d’une planche, du haut vers le bas', () => {
    const w = 40, h = 30;
    const a = new Uint8Array(w * h);
    for (let y = 2; y < 10; y++) for (let x = 2; x < 12; x++) a[y * w + x] = 255; // pièce 1
    for (let y = 15; y < 28; y++) for (let x = 20; x < 38; x++) a[y * w + x] = 255; // pièce 2
    a[0] = 255; // poussière
    const comps = connectedComponents(a, w, h, 20);
    expect(comps).toHaveLength(2);
    expect(comps[0]).toMatchObject({ x0: 2, y0: 2, x1: 11, y1: 9, area: 80 });
    expect(comps[1].area).toBe(18 * 13);
  });

  it('baguette magique : prend la zone de même couleur sans traverser le trait', () => {
    const w = 20, h = 10;
    const img = rgbaImage(w, h, (x) => (x === 10 ? [0, 0, 0, 255] : x < 10 ? [200, 30, 30, 255] : [205, 35, 30, 255]));
    const m = floodSelect(img, w, h, 3, 3, 0.1);
    expect(maskArea(m)).toBe(10 * h);
    expect(maskBounds(m)).toEqual({ x0: 0, y0: 0, x1: 9, y1: 9 });
  });

  it('additionne, soustrait et bouche les trous', () => {
    const a = emptyMask(5, 5);
    const b = emptyMask(5, 5);
    a.data.fill(1, 0, 10);
    b.data.fill(1, 5, 15);
    expect(maskArea(combineMasks(a, b, 'add'))).toBe(15);
    expect(maskArea(combineMasks(a, b, 'sub'))).toBe(5);
    const holed = emptyMask(7, 7);
    for (let y = 1; y < 6; y++) for (let x = 1; x < 6; x++) holed.data[y * 7 + x] = 1;
    holed.data[3 * 7 + 3] = 0;
    expect(closeMask(holed).data[3 * 7 + 3]).toBe(1);
  });
});

describe('SAM 2 : préparation et masque', () => {
  it('normalise l’image en 3×N×N comme SAM 2', () => {
    const img = rgbaImage(4, 2, () => [255, 255, 255, 255]);
    const t = preprocess(img, 4, 2, 8);
    expect(t.length).toBe(3 * 64);
    expect(t[0]).toBeCloseTo((1 - 0.485) / 0.229, 4);
    expect(t[64 * 2 + 10]).toBeCloseTo((1 - 0.406) / 0.225, 4);
  });

  it('met les clics à l’échelle du modèle', () => {
    const { coords, labels } = toModelCoords([{ x: 50, y: 25, label: 1 }, { x: 0, y: 0, label: 0 }], 100, 50, 1024);
    expect(Array.from(coords)).toEqual([512, 512, 0, 0]);
    expect(Array.from(labels)).toEqual([1, 0]);
  });

  it('agrandit les logits en masque binaire et choisit le meilleur', () => {
    const logits = new Float32Array([-1, 1, -1, 1, /* masque 2 */ 5, 5, 5, 5]);
    const m = logitsToMask(logits, 2, 2, 8, 4);
    expect(maskBounds(m)).toEqual({ x0: 4, y0: 0, x1: 7, y1: 3 });
    expect(bestMaskIndex([0.2, 0.9, 0.5])).toBe(1);
  });
});

describe('storyboard et couleur', () => {
  it('trouve les cases d’une planche, en ordre de lecture', () => {
    const w = 200, h = 120;
    // fond blanc, deux cases 80×45 encadrées de noir, en haut à droite d'abord dans la mémoire
    const img = rgbaImage(w, h, () => [255, 255, 255, 255]);
    const frame = (x0: number, y0: number) => {
      for (let x = x0; x < x0 + 80; x++) for (const y of [y0, y0 + 45]) img.set([0, 0, 0, 255], (y * w + x) * 4);
      for (let y = y0; y <= y0 + 45; y++) for (const x of [x0, x0 + 79]) img.set([0, 0, 0, 255], (y * w + x) * 4);
      // un petit dessin dans la case
      for (let k = 5; k < 20; k++) img.set([20, 20, 20, 255], ((y0 + 10 + k) * w + x0 + 10 + k) * 4);
    };
    frame(110, 10);
    frame(10, 12);
    frame(10, 65);
    const p = detectPanels(img, w, h, { minAreaRatio: 0.05 });
    expect(p).toHaveLength(3);
    expect(p[0].x).toBeLessThan(20);
    expect(p[1].x).toBeGreaterThan(100);
    expect(p[2].y).toBeGreaterThan(60);
  });

  it('pot de peinture : remplit la zone fermée en gardant l’ombre du crayon', () => {
    const w = 30, h = 20;
    const img = rgbaImage(w, h, (x, y) => (x === 15 ? [0, 0, 0, 255] : y > 10 && x < 15 ? [128, 128, 128, 255] : [255, 255, 255, 255]));
    const n = paintFill(img, w, h, 3, 3, [255, 0, 0], { gap: 0 });
    expect(n).toBe(15 * h);
    expect(Array.from(img.slice(0, 3))).toEqual([255, 0, 0]);
    const shade = (15 * w + 3) * 4;
    expect(img[shade]).toBeLessThan(160); // ombre gardée
    expect(img[shade + 1]).toBe(0);
    expect(Array.from(img.slice((3 * w + 20) * 4, (3 * w + 20) * 4 + 3))).toEqual([255, 255, 255]); // l'autre côté du trait est intact
  });
});

describe('légendes du storyboard', () => {
  it('trouve la ligne de dialogue sous une case', () => {
    const w = 200, h = 140;
    const img = rgbaImage(w, h, () => [0, 0, 0, 255]); // fond noir
    for (let y = 10; y < 70; y++) for (let x = 20; x < 180; x++) img.set([240, 240, 240, 255], (y * w + x) * 4); // case blanche
    for (let y = 80; y < 88; y++) for (let x = 60; x < 140; x++) if (x % 3) img.set([255, 255, 255, 255], (y * w + x) * 4); // texte blanc
    const panel = { x: 20, y: 10, width: 160, height: 60 };
    const c = findCaption(img, w, h, panel, [panel])!;
    expect(c).not.toBeNull();
    expect(c.y).toBeLessThanOrEqual(80);
    expect(c.y + c.height).toBeGreaterThanOrEqual(88);
    expect(c.x).toBeLessThanOrEqual(60);
  });
  it('rien sous une case sans texte', () => {
    const w = 100, h = 100;
    const img = rgbaImage(w, h, () => [255, 255, 255, 255]);
    expect(findCaption(img, w, h, { x: 10, y: 10, width: 80, height: 40 }, [])).toBeNull();
  });
});
