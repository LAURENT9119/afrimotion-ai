import { cutPolygon, removeBackground, resizeAsset, trimAsset } from './cut';
import { ensureImages, getImage } from './images';
import { renderScene } from './render';
import { AMBIANCES, DEFAULT_LOOK } from './look';
import { animaticFromAsset } from '../ui/storyboard';
import { getSam } from './sam';
import * as segment from './segment';
import { useEditor } from './store';

/**
 * Console de script : les mêmes commandes que les boutons de l'éditeur, accessibles depuis
 * la console du navigateur (window.afrimotion) pour automatiser une mise en place répétitive
 * (ex. découper 20 bouches identiques) ou tester l'éditeur de bout en bout.
 */
export function installScripting() {
  (window as unknown as { afrimotion: unknown }).afrimotion = {
    editor: useEditor,
    get project() {
      return useEditor.getState().project;
    },
    cutPolygon,
    removeBackground,
    resizeAsset,
    trimAsset,
    ensureImages,
    getImage,
    ...segment,
    /** Rend une image du film (comme à l'export) et renvoie un PNG en data URL. */
    renderFrame(frame: number, opts: { camera?: boolean; motionBlur?: boolean } = {}) {
      const p = useEditor.getState().project;
      const c = document.createElement('canvas');
      c.width = p.settings.width;
      c.height = p.settings.height;
      renderScene(c.getContext('2d')!, p, { frame, camera: opts.camera ?? true, motionBlur: opts.motionBlur ?? false });
      return c.toDataURL('image/png');
    },
    getSam,
    animaticFromAsset,
    AMBIANCES,
    DEFAULT_LOOK,
  };
}
