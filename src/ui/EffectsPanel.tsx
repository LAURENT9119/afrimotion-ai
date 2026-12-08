import { useState } from 'react';
import { EFFECT_LABELS, defaultEffect, type Effect, type EffectKind } from '../core/effects';
import { useEditor } from '../core/store';
import { uid } from '../core/types';

const KINDS = Object.keys(EFFECT_LABELS) as EffectKind[];

function Slider({ label, value, onChange, min = 0, max = 1, step = 0.05, fmt }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; fmt?: (v: number) => string }) {
  return (
    <label>
      {label} : {fmt ? fmt(value) : `${Math.round(value * 100)} %`}
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function EffectsPanel() {
  const s = useEditor();
  const { project, frame, selectedEffectId } = s;
  const [kind, setKind] = useState<EffectKind>('rain');
  const effects = project.effects ?? [];
  const sel = effects.find((e) => e.id === selectedEffectId);
  const upd = (patch: Partial<Effect>) => sel && s.updateEffect(sel.id, patch);
  const maxF = project.settings.durationFrames - 1;

  return (
    <section>
      <h3>Effets</h3>
      <div className="row">
        <select value={kind} onChange={(e) => setKind(e.target.value as EffectKind)} data-testid="effect-kind">
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {EFFECT_LABELS[k]}
            </option>
          ))}
        </select>
        <button
          data-testid="add-effect"
          onClick={() => {
            s.addEffect(defaultEffect(kind, uid('fx'), project, frame));
            s.setStatus(
              kind === 'wind'
                ? 'Vent ajouté : il fait aussi flotter les os « ressort » (cheveux, foulards, pagnes).'
                : `${EFFECT_LABELS[kind]} ajouté à l’image ${frame + 1}. Glissez-le dans la scène pour le placer.`,
            );
          }}
        >
          Ajouter
        </button>
      </div>
      <ul className="list">
        {effects.map((e) => (
          <li key={e.id} className={e.id === selectedEffectId ? 'sel' : ''} onClick={() => s.selectEffect(e.id)}>
            <span>✦ {e.name}</span>
            <small>
              {e.start + 1}–{e.end + 1}
            </small>
          </li>
        ))}
      </ul>
      {sel && (
        <div className="subpanel">
          <label>
            Nom
            <input value={sel.name} onChange={(e) => upd({ name: e.target.value.slice(0, 60) })} />
          </label>
          <div className="row">
            <label>
              Début
              <input type="number" min={1} max={maxF + 1} value={sel.start + 1} onChange={(e) => upd({ start: Math.max(0, Math.min(maxF, Number(e.target.value) - 1)) })} />
            </label>
            <label>
              Fin
              <input type="number" min={1} max={maxF + 1} value={sel.end + 1} onChange={(e) => upd({ end: Math.max(0, Math.min(maxF, Number(e.target.value) - 1)) })} />
            </label>
          </div>
          <Slider label="Intensité" value={sel.intensity} onChange={(v) => upd({ intensity: v })} />
          <Slider label={sel.kind === 'dust' || sel.kind === 'explosion' ? 'Taille' : sel.kind === 'water' ? 'Houle' : 'Vitesse'} value={sel.scale} onChange={(v) => upd({ scale: v })} />
          {(sel.kind === 'rain' || sel.kind === 'wind') && (
            <Slider label="Direction" value={sel.angle} min={-180} max={180} step={5} fmt={(v) => `${v}°`} onChange={(v) => upd({ angle: v })} />
          )}
          <div className="row">
            <label>
              Couleur
              <input type="color" value={sel.color} onChange={(e) => upd({ color: e.target.value })} />
            </label>
            <label className="inline">
              <input type="checkbox" checked={sel.front} onChange={(e) => upd({ front: e.target.checked })} /> Devant les personnages
            </label>
          </div>
          <button onClick={() => upd({ seed: Math.floor(Math.random() * 1e6) })} title="Même réglages, autre répartition">🎲 Varier</button>{' '}
          <button className="danger" onClick={() => s.deleteEffect(sel.id)}>Supprimer l’effet</button>
        </div>
      )}
    </section>
  );
}
