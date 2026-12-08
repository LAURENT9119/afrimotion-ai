import { DEFAULT_SAM_SOURCE, SamEngine, getSam, setSam } from '../core/sam';
import { splitPieces } from '../core/segment';
import { useEditor } from '../core/store';

/** Découpage automatique : pièces séparées, baguette magique et IA de segmentation SAM 2 (locale). */
export function SegmentPanel() {
  const s = useEditor();
  const { samStatus } = s;
  const layer = s.project.layers.find((l) => l.id === s.selectedLayerId);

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
