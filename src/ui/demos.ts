import { parseProject } from '../core/serialize';
import { useEditor } from '../core/store';

/**
 * Démo de référence : planches dessinées à la main par le concepteur (Le Roi au village Wouri),
 * découpées, riggées et animées dans AfriMotion (aucune image générée).
 */
export const ROI_DEMO_URL = `${import.meta.env.BASE_URL}demos/roi-village-wouri.afrimotion.json`;

export async function loadRoiDemo(): Promise<void> {
  const s = useEditor.getState();
  s.setStatus('Chargement de la démo du Roi…');
  try {
    const res = await fetch(ROI_DEMO_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    s.loadProject(parseProject(await res.text()));
    useEditor.getState().setStatus('Démo « Le Roi au village Wouri » : appuyez sur Lecture (Espace). Têtes, canne, poussière, lumière : tout est modifiable.');
  } catch (e) {
    s.setStatus(`Démo introuvable : ${(e as Error).message}`);
  }
}
