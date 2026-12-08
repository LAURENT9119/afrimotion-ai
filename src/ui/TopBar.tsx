import { useRef, useState } from 'react';
import { readImageFile } from '../core/images';
import { isAudioFile, readAudioFile } from '../core/audio';
import { readPsdFile } from '../core/psd';
import { demoEmotions, demoProject } from '../core/demo';
import { parseProject, serializeProject } from '../core/serialize';
import { useEditor, type Tool } from '../core/store';
import { uid } from '../core/types';
import { BRAND } from '../core/brand';
import { LogoMark } from './Logo';
import { startStoryboard } from './storyboard';
import { downloadBlob, exportMp4, exportPngSequence, mp4Supported, safeName } from '../export/exporters';

const TOOLS: { id: Tool; label: string; key: string; title: string }[] = [
  { id: 'select', label: '↖ Sélection', key: 'V', title: 'Sélectionner, déplacer un calque, tourner un os' },
  { id: 'lasso', label: '✂ Lasso', key: 'L', title: 'Découper une partie du calque au lasso' },
  { id: 'wand', label: '🪄 Baguette', key: 'W', title: 'Sélectionner une zone de même couleur puis la découper' },
  { id: 'sam', label: '✨ Découpe IA', key: 'S', title: 'Cliquer sur une forme : SAM 2 propose son contour (local)' },
  { id: 'paint', label: '🎨 Peinture', key: 'P', title: 'Colorier un dessin au trait (pot de peinture sous le crayon)' },
  { id: 'bone', label: '🦴 Os', key: 'B', title: 'Créer des os (pose de repos)' },
  { id: 'pan', label: '✋ Vue', key: 'H', title: 'Déplacer la vue' },
];

export function TopBar() {
  const s = useEditor();
  const imgInput = useRef<HTMLInputElement>(null);
  const projInput = useRef<HTMLInputElement>(null);
  const sbInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const confirmDiscard = () => !useEditor.getState().dirty || window.confirm('Les modifications non enregistrées seront perdues. Continuer ?');

  const onImages = async (files: File[]) => {
    if (!files.length) return;
    const assets = [];
    for (const f of files) {
      if (isAudioFile(f)) {
        try {
          const audio = await readAudioFile(f);
          s.setAudio(audio);
          s.setStatus(`Son « ${f.name} » ajouté (${audio.duration.toFixed(1)} s). Réglez la synchro labiale dans le panneau.`);
        } catch (e) {
          s.setStatus(`${f.name} : ${(e as Error).message}`, 'error');
        }
        continue;
      }
      if (/\.psd$/i.test(f.name) || f.type === 'image/vnd.adobe.photoshop') {
        try {
          const doc = await readPsdFile(f);
          s.addPositionedLayers(doc);
          s.setStatus(`${f.name} : ${doc.parts.length} calques importés à leur place. Créez les os puis liez chaque pièce.`);
        } catch (e) {
          s.setStatus(`${f.name} : ${(e as Error).message}`, 'error');
        }
        continue;
      }
      try {
        assets.push(await readImageFile(f, uid('asset')));
      } catch (e) {
        s.setStatus(`${f.name} : ${(e as Error).message}`, 'error');
      }
    }
    if (assets.length) {
      s.addImageLayers(assets);
      s.setStatus(`${assets.length} image(s) importée(s). Utilisez « Découpe » pour séparer les membres.`);
    }
  };

  const onOpen = async (f: File | undefined) => {
    if (!f) return;
    try {
      s.loadProject(parseProject(await f.text()));
      s.setStatus(`Projet « ${f.name} » ouvert.`);
    } catch (e) {
      s.setStatus((e as Error).message, 'error');
    }
  };

  const save = () => {
    const p = useEditor.getState().project;
    downloadBlob(new Blob([serializeProject(p)], { type: 'application/json' }), `${safeName(p.settings.name)}.afrimotion.json`);
    s.markSaved();
    s.setStatus('Projet enregistré.');
  };

  const runExport = async (kind: 'mp4' | 'png') => {
    const p = useEditor.getState().project;
    s.setPlaying(false);
    try {
      const prog = (d: number, t: number) => setBusy(`Rendu ${kind.toUpperCase()} : image ${d}/${t}`);
      const blob = kind === 'mp4' ? await exportMp4(p, prog) : await exportPngSequence(p, prog);
      downloadBlob(blob, `${safeName(p.settings.name)}.${kind === 'mp4' ? 'mp4' : 'png.zip'}`);
      s.setStatus(`Export ${kind.toUpperCase()} terminé (${(blob.size / 1024 / 1024).toFixed(1)} Mo).`);
    } catch (e) {
      s.setStatus(`Export impossible : ${(e as Error).message}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <header className="topbar">
      <div className="brand" title={`${BRAND.name} ${BRAND.suffix} ${BRAND.version} · conçu par ${BRAND.creator}`}>
        <LogoMark size={30} />
        <div>
          <strong>
            {BRAND.name}
            <span>{BRAND.suffix}</span>
          </strong>
          <small>par {BRAND.creator}</small>
        </div>
      </div>
      <div className="group">
        <button onClick={() => confirmDiscard() && s.resetProject()}>Nouveau</button>
        <button onClick={() => projInput.current?.click()} data-testid="open">Ouvrir…</button>
        <button onClick={save} title="Ctrl+S" data-testid="save">Enregistrer{s.dirty ? ' •' : ''}</button>
        <button onClick={() => confirmDiscard() && (s.loadProject(demoProject()), s.setStatus('Démo chargée : appuyez sur Lecture.'))} data-testid="demo">
          Démo saut
        </button>
        <button onClick={() => confirmDiscard() && (s.loadProject(demoEmotions()), s.setStatus('Démo émotions : 6 expressions dans le panneau, vent, pluie, explosion, mer.'))} data-testid="demo-emotions">
          Démo émotions
        </button>
      </div>
      <div className="group">
        <button className="primary" onClick={() => imgInput.current?.click()} data-testid="import">Importer (image, PSD, son)</button>
        <button onClick={() => sbInput.current?.click()} title="Une planche de storyboard devient les plans d'une animatique" data-testid="storyboard">
          🎬 Storyboard
        </button>
      </div>
      <div className="group tools">
        {TOOLS.map((t) => (
          <button key={t.id} className={s.tool === t.id ? 'active' : ''} title={`${t.title} (${t.key})`} onClick={() => s.setTool(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="group">
        <button onClick={s.undo} disabled={!s.past.length} title="Annuler (Ctrl+Z)">↶</button>
        <button onClick={s.redo} disabled={!s.future.length} title="Rétablir (Ctrl+Maj+Z)">↷</button>
      </div>
      <div className="group right">
        {busy && <span className="busy">{busy}</span>}
        <button disabled={!!busy} onClick={() => runExport('mp4')} title={mp4Supported() ? 'Vidéo H.264' : 'Nécessite Chrome/Edge (WebCodecs)'}>
          Export MP4
        </button>
        <button disabled={!!busy} onClick={() => runExport('png')}>Export PNG</button>
        <button className="help" onClick={() => s.setGuide('start')} title="Guide pas à pas (F1)" data-testid="guide-btn">
          ? Guide
        </button>
      </div>
      <input ref={imgInput} type="file" accept="image/png,image/jpeg,image/webp,.psd,image/vnd.adobe.photoshop,audio/*,.wav,.mp3,.ogg,.flac,.m4a" multiple hidden onChange={(e) => {
          // copier la liste avant de vider le champ (la FileList est vivante)
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          onImages(files);
        }} />
      <input ref={sbInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          startStoryboard(f);
        }} />
      <input ref={projInput} type="file" accept=".json,.afrimotion,application/json" hidden onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          onOpen(f);
        }} />
    </header>
  );
}
