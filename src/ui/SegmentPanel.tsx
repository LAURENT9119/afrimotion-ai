import { useState } from 'react';
import { resizeAsset } from '../core/cut';
import { ensureImages } from '../core/images';
import { DEFAULT_SAM_SOURCE, SamEngine, getSam, setSam } from '../core/sam';
import { assetRGBA, cropPanels, detectPanels, splitPieces } from '../core/segment';
import { useEditor } from '../core/store';

/** Découpage automatique : pièces séparées, baguette magique et IA de segmentation SAM 2 (locale). */
export function SegmentPanel() {
  const s = useEditor();
  const { samStatus } = s;
  const layer = s.project.layers.find((l) => l.id === s.selectedLayerId);
  const [shotSeconds, setShotSeconds] = useState(2);

  const makeAnimatic = async () => {
    if (!layer) return;
    try {
      const src = s.project.assets[layer.assetId];
      const im = assetRGBA(src);
      const panels = detectPanels(im.data, im.width, im.height);
      if (!panels.length) throw new Error('Aucune case trouvée : le storyboard doit avoir des cases encadrées.');
      const crops = cropPanels(src, panels);
      await ensureImages(crops);
      const W = 1920, H = 1080;
      const shots = crops.map((a) => ({ asset: resizeAsset(a, Math.max(W / a.width, H / a.height)), seconds: shotSeconds }));
      shots.forEach((sh, i) => (sh.asset.name = `Plan ${i + 1}`));
      await ensureImages(shots.map((x) => x.asset));
      s.buildAnimatic(layer.id, shots, { width: W, height: H });
      s.setCameraView(true);
      s.setStatus(`${shots.length} cases trouvées : animatique de ${shots.length} plans (${Math.round(shots.length * shotSeconds)} s). Réglez la durée de chaque plan dans ses propriétés.`);
    } catch (err) {
      s.setStatus((err as Error).message, 'error');
    }
  };

  const load = async (make: () => Promise<SamEngine>) => {
    s.setSamStatus({ state: 'loading', progress: 0 });
    try {
      const e = await make();
      setSam(e);
      s.setSamStatus({ state: 'ready', message: `prêt (${e.backend === 'webgpu' ? 'carte graphique' : 'processeur'})` });
      s.setTool('sam');
    } catch (err) {
      s.setSamStatus({ state: 'error', message: (err as Error).message });
    }
  };

  return (
    <section data-testid="segment-panel">
      <h3>Découpage automatique</h3>
      <div className="row buttons">
        <button
          data-testid="split-pieces"
          disabled={!layer}
          title="Chaque dessin isolé de la planche (après suppression du fond) devient un calque"
          onClick={() => {
            if (!layer) return;
            try {
              const pieces = splitPieces(s.project.assets[layer.assetId]);
              s.splitLayer(layer.id, pieces);
              s.setStatus(`${pieces.length} pièces trouvées et rangées en calques.`);
            } catch (err) {
              s.setStatus((err as Error).message, 'error');
            }
          }}
        >
          Séparer les pièces
        </button>
      </div>
      <h4>Storyboard → animatique</h4>
      <p className="hint">Importez la planche, sélectionnez-la, puis : chaque case devient un plan plein cadre, à la suite, avec un léger travelling. Ensuite, découpez et animez les éléments de chaque plan.</p>
      <div className="row buttons">
        <label>
          Secondes par plan
          <input type="number" min={0.25} step={0.25} value={shotSeconds} onChange={(e) => setShotSeconds(Math.max(0.25, Number(e.target.value) || 2))} />
        </label>
        <button data-testid="make-animatic" disabled={!layer} onClick={makeAnimatic}>
          Créer les plans
        </button>
      </div>
      <h4>Mise en couleur</h4>
      <div className="row">
        <label>
          Couleur
          <input type="color" value={s.paintColor} onChange={(e) => s.setPaint({ paintColor: e.target.value })} data-testid="paint-color" />
        </label>
        <label>
          Fermer les trous {s.paintGap} px
          <input type="range" min={0} max={8} value={s.paintGap} onChange={(e) => s.setPaint({ paintGap: Number(e.target.value) })} />
        </label>
      </div>
      <div className="swatches">
        {['#e8b48a', '#8d5524', '#c68642', '#2b2b2b', '#1f3a93', '#b03a2e', '#f4d03f', '#27ae60', '#f5f0e6', '#7f8c8d'].map((c) => (
          <button key={c} className={`swatch ${s.paintColor === c ? 'active' : ''}`} style={{ background: c }} title={c} onClick={() => { s.setPaint({ paintColor: c }); s.setTool('paint'); }} />
        ))}
      </div>
      <label>
        Baguette magique : tolérance {Math.round(s.wandTolerance * 100)} %
        <input type="range" min={1} max={50} value={Math.round(s.wandTolerance * 100)} onChange={(e) => s.setWandTolerance(Number(e.target.value) / 100)} />
      </label>
      <h4>Découpe IA (SAM 2)</h4>
      <p className="hint">
        Segment Anything 2.1 de Meta (licence Apache 2.0) tourne sur votre machine : aucune image n’est envoyée. Il propose le contour d’une
        forme cliquée ; vous corrigez et validez. Le modèle est téléchargé une seule fois.
      </p>
      {samStatus.state === 'ready' || getSam() ? (
        <p className="hint ok" data-testid="sam-status">✓ Modèle {samStatus.message ?? 'prêt'}. Outil « ✨ Découpe IA » (touche S).</p>
      ) : samStatus.state === 'loading' ? (
        <p className="hint" data-testid="sam-status">
          Chargement… {samStatus.progress ? `${Math.round(samStatus.progress * 100)} %` : ''}
        </p>
      ) : (
        <>
          {samStatus.state === 'error' && <p className="hint error" data-testid="sam-status">{samStatus.message}</p>}
          <div className="row buttons">
            <button
              data-testid="sam-download"
              onClick={() => load(() => SamEngine.fromUrls(DEFAULT_SAM_SOURCE, (f) => s.setSamStatus({ state: 'loading', progress: f })))}
            >
              Télécharger {DEFAULT_SAM_SOURCE.name}
            </button>
          </div>
          <label className="file-pick">
            Ou fichiers locaux (encoder.onnx puis decoder.onnx)
            <input
              type="file"
              accept=".onnx,.ort"
              multiple
              data-testid="sam-files"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = '';
                const enc = files.find((f) => /enc/i.test(f.name));
                const dec = files.find((f) => /dec/i.test(f.name));
                if (!enc || !dec) return s.setSamStatus({ state: 'error', message: 'Choisissez les deux fichiers : encodeur et décodeur.' });
                load(async () => SamEngine.create({ encoder: await enc.arrayBuffer(), decoder: await dec.arrayBuffer() }));
              }}
            />
          </label>
        </>
      )}
    </section>
  );
}
