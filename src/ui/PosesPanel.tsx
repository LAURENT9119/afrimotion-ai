import { useState } from 'react';
import { INTERP_LABELS } from '../core/interpolate';
import { useEditor } from '../core/store';
import { INTERPS, type Interp } from '../core/types';

/** Bibliothèque d'expressions : enregistrer la pose du visage, la rappeler à n'importe quelle image. */
export function PosesPanel() {
  const s = useEditor();
  const { project, selectedBoneId, frame } = s;
  const [name, setName] = useState('');
  const [interp, setInterp] = useState<Interp>('ease');
  const bone = project.bones.find((b) => b.id === selectedBoneId);
  const poses = project.poses ?? [];

  return (
    <section>
      <h3>Expressions et poses</h3>
      {poses.length === 0 && <p className="hint">Placez les sourcils, paupières et la bouche, sélectionnez l’os de la tête, puis enregistrez l’expression.</p>}
      <div className="poses">
        {poses.map((p) => (
          <span key={p.id} className="pose-chip">
            <button onClick={() => (s.applyPose(p.id, interp), s.setStatus(`« ${p.name} » posée à l’image ${frame + 1}. Le passage depuis la clé précédente est animé.`))} data-testid={`pose-${p.name}`}>
              {p.name}
            </button>
            <button className="x" title="Supprimer" onClick={() => s.deletePose(p.id)}>
              ×
            </button>
          </span>
        ))}
      </div>
      {poses.length > 0 && (
        <label>
          Transition vers l’expression
          <select value={interp} onChange={(e) => setInterp(e.target.value as Interp)}>
            {INTERPS.map((i) => (
              <option key={i} value={i}>
                {INTERP_LABELS[i]}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="row">
        <input placeholder={bone ? `Nom (ex. Joie)` : 'Sélectionnez un os'} value={name} disabled={!bone} onChange={(e) => setName(e.target.value.slice(0, 40))} />
        <button
          disabled={!bone || !name.trim()}
          onClick={() => {
            s.savePose(name.trim(), bone!.id);
            s.setStatus(`Expression « ${name.trim()} » enregistrée (os « ${bone!.name} » et ses enfants).`);
            setName('');
          }}
        >
          Enregistrer
        </button>
      </div>
    </section>
  );
}
