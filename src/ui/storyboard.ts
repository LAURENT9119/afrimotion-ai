import { resizeAsset } from '../core/cut';
import { ensureImages, readImageFile } from '../core/images';
import { assetRGBA, cropPanels, detectPanels, findCaption, interestPoint } from '../core/segment';
import { useEditor } from '../core/store';
import { uid, type Asset } from '../core/types';

export const ANIMATIC_SIZE = { width: 1920, height: 1080 };

/** Planche de storyboard → animatique : une case = un plan plein cadre, à la suite. */
export async function animaticFromAsset(sheet: Asset, sheetLayerId: string | null, secondsPerShot: number | number[] = 2): Promise<number> {
  const secs = (i: number) => (Array.isArray(secondsPerShot) ? secondsPerShot[i] ?? 2 : secondsPerShot);
  const s = useEditor.getState();
  await ensureImages([sheet]);
  const im = assetRGBA(sheet);
  const panels = detectPanels(im.data, im.width, im.height);
  if (!panels.length)
    throw new Error("Aucune case trouvée. Le storyboard doit avoir des cases encadrées (traits ou fond sombre). Sinon, importez chaque image séparément.");
  const crops = cropPanels(sheet, panels);
  await ensureImages(crops);
  const { width: W, height: H } = ANIMATIC_SIZE;
  // dialogues écrits sous les cases : ils deviennent les sous-titres des plans
  const capRects = panels.map((p) => findCaption(im.data, im.width, im.height, p, panels));
  const capCrops = cropPanels(sheet, capRects.map((r) => r ?? { x: 0, y: 0, width: 1, height: 1 }));
  await ensureImages(capCrops);
  const shots = crops.map((a, i) => {
    const f = Math.max(W / a.width, H / a.height) * 1.04;
    const asset = resizeAsset(a, f);
    asset.name = `Plan ${i + 1}`;
    let caption = null;
    if (capRects[i]) {
      const c = capCrops[i];
      caption = resizeAsset(c, Math.min(f, (W * 0.8) / c.width, (H * 0.12) / c.height));
      caption.name = `Dialogue ${i + 1}`;
    }
    return { asset, seconds: secs(i), caption, focus: interestPoint(im.data, im.width, panels[i]) };
  });
  await ensureImages(shots.flatMap((x) => (x.caption ? [x.asset, x.caption] : [x.asset])));
  s.buildAnimatic(sheetLayerId, shots, ANIMATIC_SIZE, { fade: 6, motion: true });
  s.setCameraView(false);
  s.setTool('select');
  s.setStatus(
    `${shots.length} cases trouvées → ${shots.length} plans, ${shots.filter((x) => x.caption).length} dialogues en sous-titres (${Math.round(shots.reduce((a, x) => a + x.seconds, 0))} s). Appuyez sur Lecture. Pour animer un élément : choisissez le plan dans « Calques », découpez-le (Baguette ou Découpe IA), puis posez des os. Le Guide (?) explique tout.`,
  );
  return shots.length;
}

export async function importStoryboardFile(file: File, secondsPerShot = 2): Promise<number> {
  const asset = await readImageFile(file, uid('asset'));
  return animaticFromAsset(asset, null, secondsPerShot);
}

/** Depuis un bouton : nouveau projet d'animatique à partir d'un fichier de planche. */
export async function startStoryboard(file: File | undefined) {
  if (!file) return;
  const s = useEditor.getState();
  if (s.project.layers.length && s.dirty && !window.confirm('Créer une nouvelle animatique ? Les modifications non enregistrées du projet actuel seront perdues.')) return;
  if (s.project.layers.length) s.resetProject();
  s.setStatus(`Analyse de « ${file.name} »…`);
  try {
    await importStoryboardFile(file);
    useEditor.getState().updateSettings({ name: file.name.replace(/\.[^.]+$/, '') });
  } catch (err) {
    s.setStatus((err as Error).message, 'error');
  }
}
