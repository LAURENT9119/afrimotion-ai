import { useRef } from 'react';
import { BRAND } from '../core/brand';
import { demoProject } from '../core/demo';
import { useEditor } from '../core/store';
import { LogoMark } from './Logo';
import { startStoryboard } from './storyboard';

/** Écran d'accueil (projet vide) : les points d'entrée, comme dans les logiciels pro. */
export function Welcome() {
  const s = useEditor();
  const sb = useRef<HTMLInputElement>(null);
  const empty = !s.project.layers.length && !s.project.bones.length;
  if (!empty) return null;
  const click = (sel: string) => (document.querySelector(sel) as HTMLElement | null)?.click();
  return (
    <div className="welcome" data-testid="welcome">
      <div className="welcome-card">
        <LogoMark size={96} />
        <h1>
          {BRAND.name}
          <span>{BRAND.suffix}</span>
        </h1>
        <p className="tagline">{BRAND.tagline}</p>
        <p className="creator">Conçu par {BRAND.creator}</p>
        <div className="welcome-actions">
          <button className="big primary" onClick={() => sb.current?.click()} data-testid="welcome-storyboard">
            🎬 Animer un storyboard
            <small>Une planche → les plans d’une animatique</small>
          </button>
          <button className="big" onClick={() => click('[data-testid=import]')}>
            🧍 Animer un personnage
            <small>Image, planche scannée ou PSD</small>
          </button>
          <button className="big" onClick={() => click('[data-testid=open]')}>
            📂 Ouvrir un projet
            <small>Fichier .afrimotion.json</small>
          </button>
          <button className="big" onClick={() => (s.loadProject(demoProject()), s.setStatus('Démo chargée : appuyez sur Lecture (Espace).'))}>
            ▶ Voir une démo
            <small>Personnage prêt à animer</small>
          </button>
        </div>
        <button className="link" onClick={() => s.setGuide('start')} data-testid="welcome-guide">
          📖 Ouvrir le guide pas à pas
        </button>
        <input ref={sb} type="file" accept="image/png,image/jpeg,image/webp" hidden data-testid="storyboard-file" onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          startStoryboard(f);
        }} />
      </div>
    </div>
  );
}
