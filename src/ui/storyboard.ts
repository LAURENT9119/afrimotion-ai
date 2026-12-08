import { resizeAsset } from '../core/cut';
import { ensureImages, readImageFile } from '../core/images';
import { assetRGBA, cropPanels, detectPanels } from '../core/segment';
import { useEditor } from '../core/store';
import { uid, type Asset } from '../core/types';

export const ANIMATIC_SIZE = { width: 1920, height: 1080 };

/** Planche de storyboard → animatique : une case = un plan plein cadre, à la suite. */
export async function animaticFromAsset(sheet: Asset, sheetLayerId: string | null, secondsPerShot = 2): Promise<number> {
  const s = useEditor.getState();
  await ensureImages([sheet]);
  const im = assetRGBA(sheet);
  const panels = detectPanels(im.data, im.width, im.height);
  if (!panels.length)
    throw new Error("Aucune case trouvée. Le storyboard doit avoir des cases encadrées (traits ou fond sombre). Sinon, importez chaque image séparément.");
  const crops = cropPanels(sheet, panels);
  await ensureImages(crops);
  const { width: W, height: H } = ANIMATIC_SIZE;
  const shots = crops.map((a, i) => {
    const asset = resizeAsset(a, Math.max(W / a.width, H / a.height));
    asset.name = `Plan ${i + 1}`;
    return { asset, seconds: secondsPerShot };
  });
  await ensureImages(shots.map((x) => x.asset));
  s.buildAnimatic(sheetLayerId, shots, ANIMATIC_SIZE);
  s.setCameraView(true);
  s.setTool('select');
  s.setStatus(
    `${shots.length} cases trouvées → ${shots.length} plans (${Math.round(shots.length * secondsPerShot)} s). Appuyez sur Lecture. Pour animer un élément : choisissez le plan dans « Calques », découpez-le (Baguette ou Découpe IA), puis posez des os. Le Guide (?) explique tout.`,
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
