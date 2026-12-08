import { useEffect, useState } from 'react';
import { evaluateTrack } from '../core/interpolate';
import { playFrom, stopAudio } from '../core/audio';
import { autosave, loadAutosave } from '../core/persist';
import { useEditor } from '../core/store';
import type { Project } from '../core/types';
import { Properties } from './Properties';
import { Timeline } from './Timeline';
import { TopBar } from './TopBar';
import { Viewport } from './Viewport';
import { Guide } from './Guide';
import { Welcome } from './Welcome';

const AUTOSAVE_MS = 5000;

export function App() {
  const s = useEditor();
  const [recovery, setRecovery] = useState<{ project: Project; savedAt: number } | null>(null);

  // récupération après fermeture brutale (ACC-08)
  useEffect(() => {
    loadAutosave()
      .then((r) => r && (r.project.layers.length || r.project.bones.length) && setRecovery(r))
      .catch(() => undefined);
  }, []);

  // sauvegarde automatique locale
  useEffect(() => {
    const id = setInterval(() => {
      const st = useEditor.getState();
      if (!st.dirty || recovery) return;
      autosave(st.project).catch(() => st.setStatus('Sauvegarde automatique impossible (espace disque du navigateur ?).', 'error'));
    }, AUTOSAVE_MS);
    return () => clearInterval(id);
  }, [recovery]);

  // lecture à la fréquence du projet (ACC-06)
  useEffect(() => {
    if (!s.playing) return;
    let raf = 0;
    const start = performance.now();
    const f0 = useEditor.getState().frame;
    const { audio, settings } = useEditor.getState().project;
    if (audio) playFrom(audio, f0, settings.fps).catch(() => undefined);
    let lastFrame = f0;
    const tick = (now: number) => {
      const { project, setFrame } = useEditor.getState();
      const { fps, durationFrames } = project.settings;
      const f = (f0 + Math.floor(((now - start) / 1000) * fps)) % durationFrames;
      // bouclage : on relance le son au début
      if (f < lastFrame && project.audio) playFrom(project.audio, f, fps).catch(() => undefined);
      lastFrame = f;
      setFrame(f);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      stopAudio();
    };
  }, [s.playing]);

  // raccourcis clavier
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault();
        useEditor.getState().setGuide('start');
        return;
      }
      if ((e.target as HTMLElement).closest('input,select,textarea')) return;
      const st = useEditor.getState();
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) st.redo();
        else st.undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        st.redo();
      } else if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        (document.querySelector('[data-testid=save]') as HTMLButtonElement | null)?.click();
      } else if (mod) {
        return;
      } else if (e.key === ' ') {
        e.preventDefault();
        st.setPlaying(!st.playing);
      } else if (e.key === 'ArrowRight') st.setFrame(st.frame + 1);
      else if (e.key === 'ArrowLeft') st.setFrame(st.frame - 1);
      else if (e.key === 'Home') st.setFrame(0);
      else if (e.key === 'v') st.setTool('select');
      else if (e.key === 'b') st.setTool('bone');
      else if (e.key === 'l') st.setTool('lasso');
      else if (e.key === 'w') st.setTool('wand');
      else if (e.key === 'p') st.setTool('paint');
      else if (e.key === 's' && !mod) st.setTool('sam');
      else if (e.key === 'h') st.setTool('pan');
      else if (e.key === 'k' && st.selectedBoneId) {
        st.setBoneKey(st.selectedBoneId, 'rotation', evaluateTrack(st.project.tracks[st.selectedBoneId]?.rotation ?? [], st.frame));
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && st.tool === 'select') {
        if (st.selectedBoneId) st.deleteBone(st.selectedBoneId);
        else if (st.selectedLayerId) st.deleteLayer(st.selectedLayerId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (useEditor.getState().dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  return (
    <div className="app">
      <TopBar />
      {recovery && (
        <div className="banner">
          Une session non enregistrée du {new Date(recovery.savedAt).toLocaleString('fr-FR')} a été trouvée.
          <button className="primary" onClick={() => (s.loadProject(recovery.project), setRecovery(null), s.setStatus('Session restaurée.'))}>Restaurer</button>
          <button onClick={() => setRecovery(null)}>Ignorer</button>
        </div>
      )}
      <main className="workspace">
        <div className="stage">
          <Viewport />
          <Welcome />
        </div>
        <Properties />
      </main>
      <Timeline />
      {s.guide && <Guide start={s.guide} onClose={() => s.setGuide(null)} />}
      <footer className={`status ${s.status?.kind ?? ''}`} data-testid="status">
        {s.status?.text ?? 'Prêt. Choisissez un point de départ, ou ouvrez le Guide (F1).'}
        <span className="right">Local uniquement · aucune donnée envoyée</span>
      </footer>
    </div>
  );
}
