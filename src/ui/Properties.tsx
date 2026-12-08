import { useState } from 'react';
import { CameraPanel } from './CameraPanel';
import { EffectsPanel } from './EffectsPanel';
import { LipSyncPanel } from './LipSyncPanel';
import { PosesPanel } from './PosesPanel';
import { SegmentPanel } from './SegmentPanel';
import { getAlphaSampler, readImageFile } from '../core/images';
import { removeBackground, resizeAsset, trimAsset } from '../core/cut';
import { evaluateTrack as evalKeys } from '../core/interpolate';
import { evaluateTrack } from '../core/interpolate';
import { suggestMeshBones } from '../core/mesh';
import { AMBIANCES, DEFAULT_LOOK } from '../core/look';
import { PRESETS } from '../core/presets';
import { boneLength, descendants } from '../core/rig';
import { useEditor } from '../core/store';
import { uid, type Layer } from '../core/types';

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
  const [keepVolume, setKeepVolume] = useState(true);
  const [preset, setPreset] = useState(PRESETS[0].id);
  const [tolerance, setTolerance] = useState(12);
  const [scalePct, setScalePct] = useState(50);

  const imageOp = (label: string, op: () => void) => {
    try {
      op();
      s.setStatus(label);
    } catch (err) {
      s.setStatus((err as Error).message, 'error');
    }
  };

  const setDeform = (l: Layer, mode: 'rigid' | 'mesh') => {
    if (mode === 'rigid') return s.updateLayer(l.id, { deform: 'rigid' });
    const alpha = getAlphaSampler(project.assets[l.assetId]);
    const meshBones = alpha ? suggestMeshBones(project, l, alpha) : l.boneId ? [l.boneId] : [];
    s.updateLayer(l.id, { deform: 'mesh', meshBones });
    s.setStatus(
      meshBones.length > 1
        ? `Maillage activé : ${meshBones.length} os déforment ce calque. Ajustez la liste si besoin.`
        : "Maillage activé. Ajoutez un os enfant qui passe sur le dessin pour qu'il se plie.",
    );
  };

  const applyPreset = () => {
    if (!bone) return;
    const p = PRESETS.find((x) => x.id === preset)!;
    const keys = p.build({
      start: frame,
      fps: st.fps,
      end: st.durationFrames - 1,
      rotation: evaluateTrack(tr?.rotation ?? [], frame),
      tx: evaluateTrack(tr?.tx ?? [], frame),
      ty: evaluateTrack(tr?.ty ?? [], frame),
      length: boneLength(bone),
    });
    s.applyKeys(bone.id, keys);
    s.setStatus(`« ${p.label} » appliqué à « ${bone.name} » à partir de l’image ${frame + 1}. Ctrl+Z pour annuler.`);
  };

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
          <div className="row">
            <NumField
              label="Étirement"
              step={0.05}
              value={evaluateTrack(tr?.scaleX ?? [], frame, 1)}
              onChange={(v) => {
                const x = Math.max(0.05, v);
                s.applyKeys(bone.id, [
                  { prop: 'scaleX', frame, value: x, interp: 'ease' },
                  ...(keepVolume ? [{ prop: 'scaleY' as const, frame, value: Math.round((1 / Math.sqrt(x)) * 1000) / 1000, interp: 'ease' as const }] : []),
                ]);
              }}
            />
            <NumField label="Épaisseur" step={0.05} value={evaluateTrack(tr?.scaleY ?? [], frame, 1)} onChange={(v) => s.setBoneKey(bone.id, 'scaleY', Math.max(0.05, v))} />
          </div>
          <label className="inline">
            <input type="checkbox" checked={keepVolume} onChange={(e) => setKeepVolume(e.target.checked)} /> Conserver le volume (squash & stretch)
          </label>
          <p className="hint">Modifier une valeur pose une clé à l’image {frame + 1}. Ctrl+glisser un os l’étire.</p>
          <h4>Mouvement secondaire</h4>
          <label className="inline">
            <input
              type="checkbox"
              data-testid="spring"
              checked={!!bone.spring}
              disabled={!bone.parentId}
              onChange={(e) => s.updateBone(bone.id, { spring: e.target.checked ? { stiffness: 0.4, damping: 0.35 } : null })}
            />
            Suit son parent avec retard et rebond
          </label>
          {!bone.parentId && <p className="hint">Réservé aux os qui ont un parent (cheveux, foulard, queue…).</p>}
          {bone.spring && (
            <>
              <label>
                Raideur : {Math.round(bone.spring.stiffness * 100)} %
                <input type="range" min={0} max={1} step={0.05} value={bone.spring.stiffness} onChange={(e) => s.updateBone(bone.id, { spring: { ...bone.spring!, stiffness: Number(e.target.value) } })} />
              </label>
              <label>
                Amorti : {Math.round(bone.spring.damping * 100)} %
                <input type="range" min={0} max={1} step={0.05} value={bone.spring.damping} onChange={(e) => s.updateBone(bone.id, { spring: { ...bone.spring!, damping: Number(e.target.value) } })} />
              </label>
            </>
          )}
          <h4>Mouvements prêts</h4>
          <div className="row">
            <select value={preset} onChange={(e) => setPreset(e.target.value)} data-testid="preset">
              {PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <button onClick={applyPreset} data-testid="apply-preset">Appliquer</button>
          </div>
          <p className="hint">{PRESETS.find((p) => p.id === preset)?.hint}</p>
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
          <label>
            Déformation
            <select value={layer.deform ?? 'rigid'} onChange={(e) => setDeform(layer, e.target.value as 'rigid' | 'mesh')} disabled={!layer.boneId} data-testid="deform">
              <option value="rigid">Rigide (suit un seul os)</option>
              <option value="mesh">Maillage souple (plie aux articulations)</option>
            </select>
          </label>
          {layer.deform === 'mesh' && (
            <div className="checklist">
              {project.bones.map((b) => (
                <label key={b.id} className="inline">
                  <input
                    type="checkbox"
                    checked={(layer.meshBones ?? []).includes(b.id)}
                    onChange={(e) => {
                      const cur = new Set(layer.meshBones ?? []);
                      if (e.target.checked) cur.add(b.id);
                      else cur.delete(b.id);
                      s.updateLayer(layer.id, { meshBones: [...cur] });
                    }}
                  />
                  {b.name}
                </label>
              ))}
            </div>
          )}
          <div className="row">
            <NumField label="X" value={layer.x} onChange={(v) => s.updateLayer(layer.id, { x: v })} />
            <NumField label="Y" value={layer.y} onChange={(v) => s.updateLayer(layer.id, { y: v })} />
            <NumField label="Profondeur" value={layer.parallax ?? 1} step={0.05} min={0} max={10} onChange={(v) => s.updateLayer(layer.id, { parallax: Math.min(10, Math.max(0, v)) })} />
          </div>
          <div className="row">
            <NumField label="Visible de l’image" value={(layer.from ?? 0) + 1} min={1} onChange={(v) => s.updateLayer(layer.id, { from: Math.max(0, Math.round(v) - 1) })} />
            <NumField label="à l’image" value={(layer.to ?? st.durationFrames - 1) + 1} min={1} onChange={(v) => s.updateLayer(layer.id, { to: Math.max(0, Math.round(v) - 1) })} />
            <NumField label="Fondu (images)" value={layer.fade ?? 0} min={0} onChange={(v) => s.updateLayer(layer.id, { fade: Math.max(0, Math.round(v)) })} />
          </div>
          <div className="row buttons">
            <button onClick={() => s.moveLayer(layer.id, 1)} title="Passer devant">↑ Devant</button>
            <button onClick={() => s.moveLayer(layer.id, -1)} title="Passer derrière">↓ Derrière</button>
          </div>
          <h4>Lumière et ombre</h4>
          {(() => {
            const asset0 = project.assets[layer.assetId];
            const look = layer.look ?? { ...DEFAULT_LOOK, shadowGround: Math.round(layer.y + (asset0?.height ?? 0)) };
            const setLook = (patch: Partial<typeof look>) => s.updateLayer(layer.id, { look: { ...look, ...patch } });
            const amb = Object.entries(AMBIANCES).find(([, a]) => a.dark === look.toneDark && a.light === look.toneLight)?.[0] ?? '';
            const setAmb = (key: string, all: boolean) => {
              const a = AMBIANCES[key];
              const patch = a ? { toneDark: a.dark, toneLight: a.light, toneAmount: a.amount } : { toneAmount: 0 };
              const targets = all ? project.layers.filter((l) => /^Plan \d+/.test(l.name)) : [layer];
              for (const l of targets) {
                const base = l.look ?? { ...DEFAULT_LOOK, shadowGround: Math.round(l.y + (project.assets[l.assetId]?.height ?? 0)) };
                s.updateLayer(l.id, { look: { ...base, ...patch } });
              }
            };
            return (
              <>
                <div className="row">
                  <label>
                    Ambiance couleur
                    <select value={amb} onChange={(e) => setAmb(e.target.value, false)} data-testid="ambiance">
                      <option value="">— aucune —</option>
                      {Object.entries(AMBIANCES).map(([k, a]) => (
                        <option key={k} value={k}>{a.label}</option>
                      ))}
                    </select>
                  </label>
                  {/^Plan \d+/.test(layer.name) && amb && (
                    <button onClick={() => setAmb(amb, true)} title="Même ambiance pour tous les plans de l'animatique">Tous les plans</button>
                  )}
                </div>
                <div className="row">
                  <label>
                    Teinte
                    <input type="color" value={look.tint} onChange={(e) => setLook({ tint: e.target.value })} />
                  </label>
                  <NumField label="Force" value={look.tintAmount} step={0.05} min={0} max={1} onChange={(v) => setLook({ tintAmount: Math.min(1, Math.max(0, v)) })} />
                </div>
                <div className="row">
                  <label>
                    Liseré
                    <input type="color" value={look.rimColor} onChange={(e) => setLook({ rimColor: e.target.value })} />
                  </label>
                  <NumField label="Largeur px" value={look.rimWidth} min={0} max={100} onChange={(v) => setLook({ rimWidth: Math.max(0, v) })} />
                  <NumField label="Lumière °" value={look.rimAngle} step={5} onChange={(v) => setLook({ rimAngle: v })} />
                </div>
                <div className="row">
                  <NumField label="Ombre" value={look.shadow} step={0.05} min={0} max={1} onChange={(v) => setLook({ shadow: Math.min(1, Math.max(0, v)) })} />
                  <NumField label="Sol (y)" value={look.shadowGround} onChange={(v) => setLook({ shadowGround: v })} />
                  <NumField label="Longueur" value={look.shadowLength} step={0.05} min={0} max={5} onChange={(v) => setLook({ shadowLength: v })} />
                  <NumField label="Pente" value={look.shadowSkew} step={0.1} onChange={(v) => setLook({ shadowSkew: v })} />
                  <NumField label="Flou" value={look.shadowBlur} min={0} onChange={(v) => setLook({ shadowBlur: Math.max(0, v) })} />
                </div>
              </>
            );
          })()}
          <h4>Préparer l’image (planche scannée)</h4>
          <div className="row">
            <label>
              Tolérance fond {tolerance} %
              <input type="range" min={2} max={40} value={tolerance} onChange={(e) => setTolerance(Number(e.target.value))} data-testid="bg-tolerance" />
            </label>
          </div>
          <div className="row buttons">
            <button
              data-testid="remove-bg"
              title="Rend transparent le papier autour du dessin (les blancs enfermés, yeux ou col, sont gardés)"
              onClick={() =>
                imageOp('Fond supprimé. Annulez (Ctrl+Z) si trop de dessin a disparu, puis baissez la tolérance.', () => {
                  const a = removeBackground(project.assets[layer.assetId], tolerance / 100);
                  s.replaceLayerAsset(layer.id, a);
                })
              }
            >
              Supprimer le fond
            </button>
            <button
              data-testid="trim"
              title="Recadre sur les pixels visibles (image plus légère, pivot plus juste)"
              onClick={() =>
                imageOp('Image recadrée.', () => {
                  const r = trimAsset(project.assets[layer.assetId]);
                  s.replaceLayerAsset(layer.id, r.asset, r.dx, r.dy);
                })
              }
            >
              Recadrer
            </button>
          </div>
          <div className="row buttons">
            <NumField label="Échelle %" value={scalePct} min={5} max={400} onChange={(v) => setScalePct(Math.min(400, Math.max(5, v)))} />
            <button
              data-testid="resize"
              title="Redimensionne l’image autour de son centre"
              onClick={() =>
                imageOp(`Image mise à ${scalePct} %.`, () => {
                  const src = project.assets[layer.assetId];
                  const a = resizeAsset(src, scalePct / 100);
                  s.replaceLayerAsset(layer.id, a, (src.width - a.width) / 2, (src.height - a.height) / 2);
                })
              }
            >
              Redimensionner
            </button>
          </div>
          <h4>Dessins de remplacement</h4>
          <p className="hint">Pour changer de main, de bouche ou d’expression à une image donnée (comme en cut-out). Cliquez un dessin pour l’afficher à partir de l’image {frame + 1}.</p>
          <div className="drawings">
            {(layer.drawings?.length ? layer.drawings : [layer.assetId]).map((id, i) => {
              const cur = layer.drawingKeys?.length && frame >= layer.drawingKeys[0].frame ? Math.round(evalKeys(layer.drawingKeys, frame)) : 0;
              return (
                <button key={id + i} className={`thumb ${cur === i ? 'active' : ''}`} title={project.assets[id]?.name} onClick={() => s.setDrawingKey(layer.id, i)} data-testid={`drawing-${i}`}>
                  <img src={project.assets[id]?.dataUrl} alt={project.assets[id]?.name} />
                  <span>{i + 1}</span>
                </button>
              );
            })}
            <label className="thumb add" title="Ajouter un dessin (même cadrage que le dessin de base)">
              +
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                hidden
                data-testid="add-drawing"
                onChange={async (e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = '';
                  try {
                    const assets = await Promise.all(files.map((f) => readImageFile(f, uid('asset'))));
                    if (assets.length) s.addDrawings(layer.id, assets);
                  } catch (err) {
                    s.setStatus((err as Error).message, 'error');
                  }
                }}
              />
            </label>
          </div>
          <p className="hint">
            Image : {project.assets[layer.assetId]?.width}×{project.assets[layer.assetId]?.height} px
            {project.assets[layer.assetId]?.origin === 'derived' ? ' · issue d’une découpe' : ''}
          </p>
          <button className="danger" onClick={() => s.deleteLayer(layer.id)}>Supprimer le calque</button>
        </section>
      )}

      <SegmentPanel />
      <PosesPanel />
      <LipSyncPanel />
      <EffectsPanel />
      <CameraPanel />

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
          Flou de mouvement : {Math.round((st.motionBlur ?? 0) * 100)} %
          <input type="range" min={0} max={1} step={0.05} value={st.motionBlur ?? 0} onChange={(e) => s.updateSettings({ motionBlur: Number(e.target.value) })} data-testid="motion-blur" />
        </label>
        <p className="hint">Appliqué à l’export (MP4 et PNG). 50 % donne un rendu proche du cinéma.</p>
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
