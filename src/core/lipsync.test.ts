import { describe, expect, it } from 'vitest';
import { frameFeatures, guessMapping, visemeKeys, visemesFromFeatures } from './lipsync';

/** Signal synthétique : silence, voyelle grave forte, coupure courte, voyelle aiguë, silence. */
function synth(sr = 16000) {
  const seg = (sec: number, fn: (t: number) => number) => Array.from({ length: Math.round(sec * sr) }, (_, i) => fn(i / sr));
  return new Float32Array([
    ...seg(0.5, () => 0),
    ...seg(0.5, (t) => 0.8 * Math.sin(2 * Math.PI * 180 * t)), // « o » : grave et fort
    ...seg(0.06, () => 0), // « m »
    ...seg(0.5, (t) => 0.6 * Math.sin(2 * Math.PI * 2400 * t)), // « i » : aigu
    ...seg(0.5, () => 0),
  ]);
}

describe('synchronisation labiale', () => {
  const sr = 16000;
  const fps = 24;
  const samples = synth(sr);
  const frames = Math.ceil((samples.length / sr) * fps);
  const vis = visemesFromFeatures(frameFeatures(samples, sr, fps, frames));

  it('bouche au repos pendant les silences', () => {
    expect(vis[3]).toBe('rest');
    expect(vis[frames - 2]).toBe('rest');
  });
  it('son grave et fort = bouche arrondie, son aigu = bouche étirée', () => {
    expect(vis.slice(14, 22)).toContain('round');
    expect(vis.slice(28, 36)).toContain('wide');
  });
  it('une coupure brève au milieu de la parole ferme la bouche', () => {
    expect(vis.slice(22, 28)).toContain('closed');
  });
  it('chaque forme tient au moins deux images', () => {
    const keys = visemeKeys(vis);
    for (let i = 1; i < keys.length; i++) expect(keys[i].frame - keys[i - 1].frame).toBeGreaterThanOrEqual(2);
  });
  it('devine la correspondance depuis le nom des dessins', () => {
    const m = guessMapping(['Bouche neutre', 'Bouche joie', 'Bouche triste', 'Bouche surprise', 'Bouche colère']);
    expect(m.rest).toBe(0);
    expect(m.round).toBe(3);
    expect(m.wide).toBe(4);
    const p = guessMapping(['Bouche neutre', 'Bouche entrouverte', 'Bouche ouverte (a)', 'Bouche étirée (i)', 'Bouche O', 'Bouche fermée (m)', 'Bouche colère']);
    expect(p).toEqual({ rest: 0, closed: 5, small: 1, open: 2, wide: 3, round: 4 });
  });
});
