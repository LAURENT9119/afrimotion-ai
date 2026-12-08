import { describe, expect, it } from 'vitest';
import { apply } from './math2d';
import { cameraAt, cameraMatrix, emptyCamera, hasCamera } from './camera';
import { parseProject, serializeProject } from './serialize';
import { setKey } from './interpolate';
import { newProject } from './types';

describe('caméra 2D', () => {
  const p = newProject({ width: 1000, height: 500 });

  it("sans clé, la caméra ne change rien", () => {
    expect(hasCamera(p)).toBe(false);
    const m = cameraMatrix(p, 0);
    expect(apply(m, 123, 45)).toEqual([123, 45]);
  });

  it('travelling et zoom : le point visé passe au centre', () => {
    const cam = emptyCamera();
    cam.x = setKey([], 0, 700);
    cam.y = setKey([], 0, 300);
    cam.zoom = setKey([], 0, 2);
    const q = { ...p, camera: cam };
    const [x, y] = apply(cameraMatrix(q, 0), 700, 300);
    expect(x).toBeCloseTo(500);
    expect(y).toBeCloseTo(250);
    const [x2] = apply(cameraMatrix(q, 0), 710, 300);
    expect(x2).toBeCloseTo(520);
  });

  it('parallaxe : un plan à 0 reste fixe, un plan à 0,5 bouge deux fois moins', () => {
    const cam = emptyCamera();
    cam.x = setKey(setKey([], 0, 500), 10, 600);
    const q = { ...p, camera: cam };
    expect(apply(cameraMatrix(q, 10, 0), 100, 100)[0]).toBeCloseTo(100);
    expect(apply(cameraMatrix(q, 10, 1), 100, 100)[0]).toBeCloseTo(0);
    expect(apply(cameraMatrix(q, 10, 0.5), 100, 100)[0]).toBeCloseTo(50);
    expect(cameraAt(q, 5).x).toBeGreaterThan(500);
  });

  it('se sauvegarde et se relit', () => {
    const cam = emptyCamera();
    cam.zoom = setKey([], 4, 1.5);
    const back = parseProject(serializeProject({ ...p, camera: cam }));
    expect(back.camera?.zoom[0].value).toBe(1.5);
  });
});
