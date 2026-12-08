import { useRef } from 'react';
import { evaluateTrack } from '../core/interpolate';
import { useEditor } from '../core/store';
import type { Interp } from '../core/types';

export function Timeline() {
  const s = useEditor();
  const { project, frame, playing, selectedBoneId } = s;
  const { durationFrames, fps } = project.settings;
  const rulerRef = useRef<HTMLDivElement>(null);
  const scrubbing = useRef(false);

  const keyFramesOf = (boneId: string) => {
    const t = project.tracks[boneId];
    if (!t) return [] as number[];
    return [...new Set([...t.rotation, ...t.tx, ...t.ty].map((k) => k.frame))].sort((a, b) => a - b);
  };
  const allKeys = new Set(project.bones.flatMap((b) => keyFramesOf(b.id)));
  const selKeys = selectedBoneId ? keyFramesOf(selectedBoneId) : [];
  const keyHere = selectedBoneId ? project.tracks[selectedBoneId]?.rotation.find((k) => k.frame === frame) ?? project.tracks[selectedBoneId]?.tx.find((k) => k.frame === frame) : undefined;

  const frameFromEvent = (e: React.PointerEvent) => {
    const r = rulerRef.current!.getBoundingClientRect();
    return Math.floor(((e.clientX - r.left) / r.width) * durationFrames);
  };

  const keyCurrent = () => {
    if (!selectedBoneId) return;
    const t = project.tracks[selectedBoneId];
    s.setBoneKey(selectedBoneId, 'rotation', evaluateTrack(t?.rotation ?? [], frame));
  };

  const pct = (f: number) => `${((f + 0.5) / durationFrames) * 100}%`;

  return (
    <div className="timeline">
      <div className="timeline-controls">
        <button onClick={() => s.setFrame(0)} title="Début (Origine)">⏮</button>
        <button onClick={() => s.setFrame(frame - 1)} title="Image précédente (←)">◀</button>
        <button className="primary" onClick={() => s.setPlaying(!playing)} title="Lecture / pause (Espace)" data-testid="play">
          {playing ? '⏸ Pause' : '▶ Lecture'}
        </button>
        <button onClick={() => s.setFrame(frame + 1)} title="Image suivante (→)">▶</button>
        <span className="frame-counter" data-testid="frame-counter">
          Image {frame + 1} / {durationFrames} · {(frame / fps).toFixed(2)} s
        </span>
        <span className="sep" />
        <button disabled={!selectedBoneId} onClick={keyCurrent} title="Poser une clé de rotation pour l’os sélectionné (K)">◆ Clé</button>
        <button disabled={!keyHere} onClick={() => selectedBoneId && s.deleteKeysAt(selectedBoneId, frame)} title="Supprimer les clés de l’os à cette image">✕ Clé</button>
        <label className="inline">
          Interpolation
          <select
            disabled={!keyHere}
            value={keyHere?.interp ?? 'ease'}
            onChange={(e) => selectedBoneId && s.setKeyInterp(selectedBoneId, frame, e.target.value as Interp)}
          >
            <option value="ease">Accélération / décélération</option>
            <option value="linear">Linéaire</option>
            <option value="constant">Constante (pose tenue)</option>
          </select>
        </label>
        <label className="inline">
          <input type="checkbox" checked={s.onionSkin} onChange={(e) => s.setOnionSkin(e.target.checked)} /> Pelure d’oignon
        </label>
      </div>
      <div
        className="ruler"
        ref={rulerRef}
        onPointerDown={(e) => {
          scrubbing.current = true;
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          s.setPlaying(false);
          s.setFrame(frameFromEvent(e));
        }}
        onPointerMove={(e) => scrubbing.current && s.setFrame(frameFromEvent(e))}
        onPointerUp={() => (scrubbing.current = false)}
        data-testid="ruler"
      >
        {Array.from({ length: durationFrames }, (_, f) =>
          f % fps === 0 ? (
            <span key={f} className="tick major" style={{ left: `${(f / durationFrames) * 100}%` }}>
              {f / fps}s
            </span>
          ) : null,
        )}
        {[...allKeys].map((f) => (
          <span key={`a${f}`} className="key faint" style={{ left: pct(f) }} />
        ))}
        {selKeys.map((f) => (
          <span key={`s${f}`} className="key" style={{ left: pct(f) }} />
        ))}
        <span className="playhead" style={{ left: pct(frame) }} />
      </div>
      <div className="timeline-legend">
        {selectedBoneId
          ? `Clés de « ${project.bones.find((b) => b.id === selectedBoneId)?.name} » en orange ; clés des autres os en gris.`
          : 'Sélectionnez un os pour voir et poser ses clés.'}
      </div>
    </div>
  );
}
