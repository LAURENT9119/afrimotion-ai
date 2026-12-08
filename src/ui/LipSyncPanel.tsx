import { useEffect, useState } from 'react';
import { decodeAudio, monoSamples } from '../core/audio';
import { VISEMES, VISEME_LABELS, frameFeatures, guessMapping, visemeKeys, visemesFromFeatures, type Viseme } from '../core/lipsync';
import { useEditor } from '../core/store';

export function LipSyncPanel() {
  const s = useEditor();
  const { project } = s;
  const audio = project.audio;
  const fps = project.settings.fps;
  const mouthLayers = project.layers.filter((l) => (l.drawings?.length ?? 0) >= 2);
  const [layerId, setLayerId] = useState<string>('');
  const layer = mouthLayers.find((l) => l.id === layerId) ?? mouthLayers[0];
  const names = (layer?.drawings ?? []).map((id) => project.assets[id]?.name ?? id);
  const [mapping, setMapping] = useState<Record<Viseme, number> | null>(null);
  const [sensitivity, setSensitivity] = useState(0.5);
  const [busy, setBusy] = useState(false);

  // correspondance devinée d'après le nom des dessins quand on change de calque
  useEffect(() => setMapping(layer ? guessMapping(names) : null), [layer?.id, names.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  const generate = async () => {
    if (!audio || !layer || !mapping) return;
    setBusy(true);
    try {
      const buf = await decodeAudio(audio.dataUrl);
      const start = Math.max(0, audio.offsetFrame);
      const end = Math.min(project.settings.durationFrames - 1, audio.offsetFrame + Math.ceil(buf.duration * fps));
      const n = end - start + 1;
      // décalage : l'image `start` correspond à (start - offsetFrame) / fps secondes dans le son
      const feat = frameFeatures(monoSamples(buf), buf.sampleRate, fps, n, (audio.offsetFrame - start) / fps);
      const vis = visemesFromFeatures(feat, sensitivity);
      const keys = visemeKeys(vis, start).map((k) => ({ frame: k.frame, index: mapping[k.viseme] }));
      // retour au repos juste après la fin du son
      if (end + 1 < project.settings.durationFrames) keys.push({ frame: end + 1, index: mapping.rest });
      s.replaceDrawingKeys(layer.id, start, end + 1, keys);
      s.setStatus(`Synchro labiale : ${keys.length} changements de bouche posés (images ${start + 1} à ${end + 1}). Corrigez au besoin avec les dessins de remplacement.`);
    } catch (e) {
      s.setStatus((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <h3>Son et synchro labiale</h3>
      {!audio && <p className="hint">Importez un dialogue (WAV, MP3, OGG, FLAC) avec le bouton Importer.</p>}
      {audio && (
        <>
          <p className="hint">
            🔊 {audio.name} · {audio.duration.toFixed(1)} s
          </p>
          <div className="row">
            <label>
              Commence à l’image
              <input type="number" value={audio.offsetFrame + 1} onChange={(e) => s.updateAudio({ offsetFrame: Math.round(Number(e.target.value) - 1) || 0 })} />
            </label>
            <button className="danger" onClick={() => s.setAudio(null)}>Retirer</button>
          </div>
          {mouthLayers.length === 0 ? (
            <p className="hint">Ajoutez des dessins de remplacement à la bouche (au moins : repos, ouverte, arrondie, étirée), puis revenez ici.</p>
          ) : (
            <>
              <label>
                Calque bouche
                <select value={layer?.id} onChange={(e) => setLayerId(e.target.value)}>
                  {mouthLayers.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </label>
              {mapping &&
                VISEMES.map((v) => (
                  <label key={v} className="mapping">
                    {VISEME_LABELS[v]}
                    <select value={mapping[v]} onChange={(e) => setMapping({ ...mapping, [v]: Number(e.target.value) })}>
                      {names.map((n, i) => (
                        <option key={i} value={i}>
                          {i + 1}. {n}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              <label>
                Sensibilité : {Math.round(sensitivity * 100)} %
                <input type="range" min={0} max={1} step={0.05} value={sensitivity} onChange={(e) => setSensitivity(Number(e.target.value))} />
              </label>
              <button className="primary" disabled={busy} onClick={generate} data-testid="lipsync">
                {busy ? 'Analyse…' : 'Générer la synchro labiale'}
              </button>
              <p className="hint">Analyse locale de la voix (énergie et timbre) : fonctionne quelle que soit la langue.</p>
            </>
          )}
        </>
      )}
    </section>
  );
}
