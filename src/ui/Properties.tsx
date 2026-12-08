import { evaluateTrack } from '../core/interpolate';
import { descendants } from '../core/rig';
import { useEditor } from '../core/store';

function NumField({ label, value, onChange, step = 1, min, max }: { label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number }) {
  return (
    <label>
      {label}
      <input
        type="number"
        value={Number.isFinite(value) ? Math.round(value * 100) / 100 : 0}
        step={step}
        min={min}
        max={max}
        onChange={(e) => {
          const v = parseFloat(e.target.value);
          if (Number.isFinite(v)) onChange(v);
        }}
      />
    </label>
  );
}

export function Properties() {
  const s = useEditor();
  const { project, selectedLayerId, selectedBoneId, frame } = s;
  const layer = project.layers.find((l) => l.id === selectedLayerId);
  const bone = project.bones.find((b) => b.id === selectedBoneId);
  const tr = bone ? project.tracks[bone.id] : undefined;
  const st = project.settings;

  return (
    <aside className="panel right">
      {bone && (
        <section>
          <h3>Os</h3>
          <label>
            Nom
            <input value={bone.name} onChange={(e) => s.updateBone(bone.id, { name: e.target.value.slice(0, 60) })} />
          </label>
          <label>
            Parent
            <select value={bone.parentId ?? ''} onChange={(e) => s.updateBone(bone.id, { parentId: e.target.value || null })}>
              <option value="">— aucun (racine) —</option>
              {project.bones
                .filter((b) => b.id !== bone.id && !descendants(project, bone.id).has(b.id))
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
            </select>
          </label>
          <div className="row">
            <NumField label="Rotation (°)" value={evaluateTrack(tr?.rotation ?? [], frame)} onChange={(v) => s.setBoneKey(bone.id, 'rotation', v)} />
          </div>
          <div className="row">
            <NumField label="Décalage X" value={evaluateTrack(tr?.tx ?? [], frame)} onChange={(v) => s.setBoneKey(bone.id, 'tx', v)} />
            <NumField label="Décalage Y" value={evaluateTrack(tr?.ty ?? [], frame)} onChange={(v) => s.setBoneKey(bone.id, 'ty', v)} />
          </div>
          <p className="hint">Modifier une valeur pose une clé à l’image {frame + 1}.</p>
          <details>
            <summary>Pose de repos</summary>
            <div className="row">
              <NumField label="Pivot X" value={bone.headX} onChange={(v) => s.updateBone(bone.id, { headX: v })} />
              <NumField label="Pivot Y" value={bone.headY} onChange={(v) => s.updateBone(bone.id, { headY: v })} />
            </div>
            <div className="row">
              <NumField label="Extrémité X" value={bone.tailX} onChange={(v) => s.updateBone(bone.id, { tailX: v })} />
              <NumField label="Extrémité Y" value={bone.tailY} onChange={(v) => s.updateBone(bone.id, { tailY: v })} />
            </div>
          </details>
          <button className="danger" onClick={() => s.deleteBone(bone.id)}>Supprimer l’os</button>
        </section>
      )}

      {layer && (
        <section>
          <h3>Calque</h3>
          <label>
            Nom
            <input value={layer.name} onChange={(e) => s.updateLayer(layer.id, { name: e.target.value.slice(0, 60) })} />
          </label>
          <label>
            Lié à l’os
            <select value={layer.boneId ?? ''} onChange={(e) => s.updateLayer(layer.id, { boneId: e.target.value || null })} data-testid="layer-bone">
              <option value="">— aucun —</option>
              {project.bones.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <div className="row">
            <NumField label="X" value={layer.x} onChange={(v) => s.updateLayer(layer.id, { x: v })} />
            <NumField label="Y" value={layer.y} onChange={(v) => s.updateLayer(layer.id, { y: v })} />
          </div>
          <div className="row buttons">
            <button onClick={() => s.moveLayer(layer.id, 1)} title="Passer devant">↑ Devant</button>
            <button onClick={() => s.moveLayer(layer.id, -1)} title="Passer derrière">↓ Derrière</button>
          </div>
          <p className="hint">
            Image : {project.assets[layer.assetId]?.width}×{project.assets[layer.assetId]?.height} px
            {project.assets[layer.assetId]?.origin === 'derived' ? ' · issue d’une découpe' : ''}
          </p>
          <button className="danger" onClick={() => s.deleteLayer(layer.id)}>Supprimer le calque</button>
        </section>
      )}

      <section>
        <h3>Calques</h3>
        {project.layers.length === 0 && <p className="hint">Importez un dessin (PNG, JPEG ou WebP).</p>}
        <ul className="list">
          {[...project.layers].reverse().map((l) => (
            <li key={l.id} className={l.id === selectedLayerId ? 'sel' : ''} onClick={() => s.select({ layerId: l.id, boneId: null })}>
              <input
                type="checkbox"
                title="Visible"
                checked={l.visible}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => s.updateLayer(l.id, { visible: e.target.checked })}
              />
              <span>{l.name}</span>
              {l.boneId && <small>→ {project.bones.find((b) => b.id === l.boneId)?.name}</small>}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3>Squelette</h3>
        {project.bones.length === 0 && <p className="hint">Outil Os (B) : glissez sur le personnage pour créer un os.</p>}
        <ul className="list">
          {project.bones.map((b) => (
            <li key={b.id} className={b.id === selectedBoneId ? 'sel' : ''} onClick={() => s.select({ boneId: b.id, layerId: null })}>
              <span style={{ paddingLeft: depth(project.bones, b.id) * 12 }}>🦴 {b.name}</span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3>Projet</h3>
        <label>
          Nom
          <input value={st.name} onChange={(e) => s.updateSettings({ name: e.target.value.slice(0, 80) })} />
        </label>
        <div className="row">
          <NumField label="Largeur" value={st.width} min={16} max={8192} onChange={(v) => s.updateSettings({ width: Math.round(Math.min(8192, Math.max(16, v))) })} />
          <NumField label="Hauteur" value={st.height} min={16} max={8192} onChange={(v) => s.updateSettings({ height: Math.round(Math.min(8192, Math.max(16, v))) })} />
        </div>
        <div className="row">
          <label>
            Images/s
            <select value={st.fps} onChange={(e) => s.updateSettings({ fps: Number(e.target.value) })}>
              {[12, 24, 25, 30, 60].map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>
          <NumField label="Durée (images)" value={st.durationFrames} min={1} onChange={(v) => s.updateSettings({ durationFrames: Math.round(Math.min(100000, Math.max(1, v))) })} />
        </div>
        <label>
          Fond
          <span className="row">
            <input type="color" value={st.background === 'transparent' ? '#ffffff' : st.background} onChange={(e) => s.updateSettings({ background: e.target.value })} />
            <label className="inline">
              <input type="checkbox" checked={st.background === 'transparent'} onChange={(e) => s.updateSettings({ background: e.target.checked ? 'transparent' : '#ffffff' })} />
              Transparent (PNG)
            </label>
          </span>
        </label>
      </section>
    </aside>
  );
}

function depth(bones: { id: string; parentId: string | null }[], id: string): number {
  let d = 0;
  let cur = bones.find((b) => b.id === id);
  const seen = new Set<string>();
  while (cur?.parentId && !seen.has(cur.id) && d < 50) {
    seen.add(cur.id);
    cur = bones.find((b) => b.id === cur!.parentId);
    d++;
  }
  return d;
}
