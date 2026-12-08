import { cutPolygon, removeBackground, resizeAsset, trimAsset } from './cut';
import { ensureImages, getImage } from './images';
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
  };
}
