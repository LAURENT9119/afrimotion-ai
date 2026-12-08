import { useCallback, useEffect, useRef, useState } from 'react';
import { cameraMatrix, hasCamera } from '../core/camera';
import { cutPolygon, isOpaqueAt } from '../core/cut';
import { getSam, type SamPoint } from '../core/sam';
import { assetRGBA, closeMask, combineMasks, cutMask, maskArea, paintAsset, wandSelect, type Mask } from '../core/segment';
import { effectBounds } from '../core/effects';
import { onImagesLoaded } from '../core/images';
import { evaluateTrack } from '../core/interpolate';
import { apply, invert, multiply, type Mat } from '../core/math2d';
import { renderScene } from '../core/render';
import { boneLength, computePose, layerTransform } from '../core/rig';
import { useEditor } from '../core/store';

type Drag =
  | { kind: 'pan'; sx: number; sy: number; px: number; py: number }
  | { kind: 'rotate'; boneId: string; cx: number; cy: number; a0: number; v0: number }
  | { kind: 'translate'; boneId: string; sx: number; sy: number; tx0: number; ty0: number }
  | { kind: 'stretch'; boneId: string; cx: number; cy: number; d0: number; s0: number }
  | { kind: 'moveEffect'; id: string; sx: number; sy: number; x0: number; y0: number }
  | { kind: 'moveLayer'; layerId: string; sx: number; sy: number; x0: number; y0: number; inv: Mat }
  | { kind: 'newBone'; hx: number; hy: number; x: number; y: number; parentId: string | null };

const RAD = 180 / Math.PI;

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function Viewport() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const [lasso, setLasso] = useState<[number, number][]>([]);
  // sélection intelligente (baguette / IA) en coordonnées locales du calque
  const [sel, setSel] = useState<{ layerId: string; mask: Mask | null; points: SamPoint[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const selCanvas = useRef<{ mask: Mask; c: HTMLCanvasElement } | null>(null);
  const [hover, setHover] = useState<[number, number] | null>(null);
  const [, force] = useState(0);
  const fitted = useRef<string>('');

  const s = useEditor();
  const { project, frame, tool, selectedBoneId, selectedLayerId, onionSkin, cameraView } = s;
  const rigMode = tool === 'bone' || tool === 'lasso' || tool === 'wand' || tool === 'sam';
  const viewMat: Mat = [view.zoom, 0, 0, view.zoom, view.x, view.y];

  useEffect(() => onImagesLoaded(() => force((n) => n + 1)), []);

  useEffect(() => {
    const el = wrapRef.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fit = useCallback(() => {
    const { width, height } = useEditor.getState().project.settings;
    const zoom = Math.min((size.w - 40) / width, (size.h - 40) / height, 4);
    setView({ zoom, x: (size.w - width * zoom) / 2, y: (size.h - height * zoom) / 2 });
  }, [size]);

  useEffect(() => {
    const key = `${project.settings.width}x${project.settings.height}@${size.w}x${size.h}`;
    if (fitted.current !== key) {
      fitted.current = key;
      fit();
    }
  }, [project.settings.width, project.settings.height, size, fit]);

  useEffect(() => {
    if (tool !== 'lasso') setLasso([]);
    if (tool !== 'wand' && tool !== 'sam') setSel(null);
  }, [tool, selectedLayerId]);

  // rendu
  useEffect(() => {
    const c = canvasRef.current!;
    const dpr = window.devicePixelRatio || 1;
    c.width = size.w * dpr;
    c.height = size.h * dpr;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#2a2a33';
    ctx.fillRect(0, 0, size.w, size.h);
    const v: Mat = multiply([dpr, 0, 0, dpr, 0, 0], viewMat);
    // damier sous le cadre (transparence)
    ctx.save();
    ctx.setTransform(...v);
    ctx.fillStyle = '#d4d4d8';
    ctx.fillRect(0, 0, project.settings.width, project.settings.height);
    ctx.restore();
    const onion = onionSkin && !rigMode ? [frame - 2, frame + 2].filter((f) => f >= 0 && f < project.settings.durationFrames) : [];
    renderScene(ctx, project, {
      frame: rigMode ? null : frame,
      showBones: !(cameraView && !rigMode),
      selectedBoneId,
      selectedLayerId: cameraView && !rigMode ? null : selectedLayerId,
      camera: cameraView && !rigMode,
      view: v,
      onionFrames: onion,
    });
    // cadre
    ctx.save();
    ctx.setTransform(...v);
    const selFx = (project.effects ?? []).find((e) => e.id === useEditor.getState().selectedEffectId);
    if (selFx) {
      const b = effectBounds(selFx);
      ctx.save();
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 2 / view.zoom;
      ctx.setLineDash([8 / view.zoom, 5 / view.zoom]);
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.restore();
    }
    ctx.strokeStyle = '#71717a';
    ctx.lineWidth = 1 / view.zoom;
    ctx.strokeRect(0, 0, project.settings.width, project.settings.height);
    // cadre de la caméra animée (hors vue caméra)
    if (!cameraView && !rigMode && hasCamera(project)) {
      const inv = invert(cameraMatrix(project, frame, 1));
      const W = project.settings.width;
      const H = project.settings.height;
      const pts = [[0, 0], [W, 0], [W, H], [0, H]].map(([x, y]) => apply(inv, x, y));
      ctx.save();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2 / view.zoom;
      ctx.setLineDash([10 / view.zoom, 6 / view.zoom]);
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
    // os en cours de création
    if (drag?.kind === 'newBone') {
      ctx.strokeStyle = '#ea580c';
      ctx.lineWidth = 3 / view.zoom;
      ctx.beginPath();
      ctx.moveTo(drag.hx, drag.hy);
      ctx.lineTo(drag.x, drag.y);
      ctx.stroke();
    }
    // sélection intelligente : masque teinté + points de l'IA
    if (sel?.mask) {
      const layer = project.layers.find((l) => l.id === sel.layerId);
      if (layer) {
        if (selCanvas.current?.mask !== sel.mask) {
          const c = document.createElement('canvas');
          c.width = sel.mask.width;
          c.height = sel.mask.height;
          const cx = c.getContext('2d')!;
          const im = cx.createImageData(c.width, c.height);
          for (let i = 0; i < sel.mask.data.length; i++)
            if (sel.mask.data[i]) im.data.set([34, 211, 238, 110], i * 4);
          cx.putImageData(im, 0, 0);
          selCanvas.current = { mask: sel.mask, c };
        }
        ctx.drawImage(selCanvas.current.c, layer.x, layer.y);
      }
    }
    if (sel?.points.length) {
      const layer = project.layers.find((l) => l.id === sel.layerId);
      for (const p of sel.points) {
        ctx.beginPath();
        ctx.arc((layer?.x ?? 0) + p.x, (layer?.y ?? 0) + p.y, 6 / view.zoom, 0, Math.PI * 2);
        ctx.fillStyle = p.label ? '#22c55e' : '#ef4444';
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2 / view.zoom;
        ctx.fill();
        ctx.stroke();
      }
    }
    // lasso (coordonnées locales du calque sélectionné, pose de repos)
    if (lasso.length && selectedLayerId) {
      const layer = project.layers.find((l) => l.id === selectedLayerId);
      if (layer) {
        ctx.translate(layer.x, layer.y);
        ctx.strokeStyle = '#16a34a';
        ctx.fillStyle = 'rgba(22,163,74,0.15)';
        ctx.lineWidth = 2 / view.zoom;
        ctx.beginPath();
        lasso.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        if (hover) ctx.lineTo(hover[0] - layer.x, hover[1] - layer.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        for (const [x, y] of lasso) {
          ctx.beginPath();
          ctx.arc(x, y, 3 / view.zoom, 0, Math.PI * 2);
          ctx.fillStyle = '#16a34a';
          ctx.fill();
        }
      }
    }
    ctx.restore();
  });

  const toWorld = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = canvasRef.current!.getBoundingClientRect();
    return [(e.clientX - r.left - view.x) / view.zoom, (e.clientY - r.top - view.y) / view.zoom];
  };

  const pickBone = (wx: number, wy: number) => {
    const pose = computePose(project, rigMode ? null : frame);
    let best: { id: string; d: number } | null = null;
    for (const b of project.bones) {
      const m = pose.get(b.id)!;
      const [hx, hy] = apply(m, 0, 0);
      const [tx, ty] = apply(m, boneLength(b), 0);
      const d = distToSegment(wx, wy, hx, hy, tx, ty);
      if (d < 8 / view.zoom && (!best || d < best.d)) best = { id: b.id, d };
    }
    return best?.id ?? null;
  };

  const pickLayer = (wx: number, wy: number) => {
    const pose = computePose(project, rigMode ? null : frame);
    for (let i = project.layers.length - 1; i >= 0; i--) {
      const l = project.layers[i];
      if (!l.visible) continue;
      if (!rigMode && ((l.from !== undefined && frame < l.from) || (l.to !== undefined && frame > l.to))) continue;
      const [lx, ly] = apply(invert(layerTransform(project, l.id, pose)), wx, wy);
      if (isOpaqueAt(project.assets[l.assetId], lx, ly)) return l.id;
    }
    return null;
  };

  const finishLasso = async () => {
    const st = useEditor.getState();
    const layer = st.project.layers.find((l) => l.id === st.selectedLayerId);
    if (!layer || lasso.length < 3) return;
    try {
      const n = st.project.layers.length;
      const { cutAsset, remAsset, offsetX, offsetY } = await cutPolygon(st.project.assets[layer.assetId], lasso, `Pièce ${n}`);
      st.replaceLayerWithCut(layer.id, remAsset, cutAsset, offsetX, offsetY);
      st.setStatus(`« Pièce ${n} » découpée. L'image d'origine est conservée ; Ctrl+Z pour annuler.`);
    } catch (err) {
      st.setStatus((err as Error).message, 'error');
    }
    setLasso([]);
  };

  const finishSelection = () => {
    const st = useEditor.getState();
    if (!sel?.mask) return;
    const layer = st.project.layers.find((l) => l.id === sel.layerId);
    if (!layer) return;
    try {
      const n = st.project.layers.length;
      const { cutAsset, remAsset, offsetX, offsetY } = cutMask(st.project.assets[layer.assetId], closeMask(sel.mask, 1), `Pièce ${n}`);
      st.replaceLayerWithCut(layer.id, remAsset, cutAsset, offsetX, offsetY);
      st.setStatus(`« Pièce ${n} » découpée. Ctrl+Z pour annuler.`);
    } catch (err) {
      st.setStatus((err as Error).message, 'error');
    }
    setSel(null);
  };

  const smartClick = async (lx: number, ly: number, layerId: string, mode: 'set' | 'add' | 'sub') => {
    const st = useEditor.getState();
    const layer = st.project.layers.find((l) => l.id === layerId)!;
    const asset = st.project.assets[layer.assetId];
    const prev = sel && sel.layerId === layerId ? sel : null;
    if (tool === 'wand') {
      const m = wandSelect(asset, lx, ly, st.wandTolerance);
      if (!maskArea(m)) return st.setStatus('Rien à sélectionner ici (pixel transparent).', 'error');
      const mask = combineMasks(prev?.mask ?? null, m, mode);
      setSel({ layerId, mask, points: [] });
      st.setStatus(`Sélection : ${maskArea(mask)} px. Maj+clic ajoute, Ctrl+clic retire, Entrée découpe.`);
      return;
    }
    const sam = getSam();
    if (!sam) return st.setStatus('Chargez d’abord le modèle de découpe IA (panneau « Découpe IA » à droite).', 'error');
    const points: SamPoint[] = [...(prev?.points ?? []), { x: lx, y: ly, label: mode === 'sub' ? 0 : 1 }];
    setSel({ layerId, mask: prev?.mask ?? null, points });
    setBusy(true);
    try {
      const im = assetRGBA(asset);
      const t0 = performance.now();
      const mask = await sam.segment(asset.id, im.data, im.width, im.height, points);
      setSel({ layerId, mask, points });
      st.setStatus(`IA : ${maskArea(mask)} px en ${Math.round(performance.now() - t0)} ms. Clic = ajouter un point, Ctrl+clic = exclure, Entrée = découper.`);
    } catch (err) {
      st.setStatus((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((tool === 'wand' || tool === 'sam') && !(e.target as HTMLElement).closest('input,select,textarea')) {
        if (e.key === 'Enter') finishSelection();
        if (e.key === 'Escape') setSel(null);
        if (e.key === 'Backspace' && tool === 'sam' && sel) setSel({ ...sel, points: sel.points.slice(0, -1) });
        return;
      }
      if (tool !== 'lasso' || (e.target as HTMLElement).closest('input,select,textarea')) return;
      if (e.key === 'Enter') finishLasso();
      if (e.key === 'Escape') setLasso([]);
      if (e.key === 'Backspace') setLasso((p) => p.slice(0, -1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const [wx, wy] = toWorld(e);
    const st = useEditor.getState();
    if (tool === 'pan' || e.button === 1 || (e.button === 0 && e.altKey)) {
      setDrag({ kind: 'pan', sx: e.clientX, sy: e.clientY, px: view.x, py: view.y });
      return;
    }
    if (e.button !== 0) return;

    if (tool === 'paint') {
      const id = pickLayer(wx, wy) ?? selectedLayerId;
      const layer = project.layers.find((l) => l.id === id);
      if (!layer) return st.setStatus('Cliquez sur un dessin pour le colorier.', 'error');
      const pose = computePose(project, frame);
      const [lx, ly] = apply(invert(layerTransform(project, layer.id, pose)), wx, wy);
      try {
        const { asset, painted } = paintAsset(project.assets[layer.assetId], lx, ly, st.paintColor, st.paintGap);
        st.replaceLayerAsset(layer.id, asset);
        useEditor.setState({ selectedLayerId: layer.id, selectedBoneId: null });
        st.setStatus(`${painted} px coloriés. Ctrl+Z pour annuler ; augmentez « fermer les trous » si la couleur déborde.`);
      } catch (err) {
        st.setStatus((err as Error).message, 'error');
      }
      return;
    }

    if (tool === 'wand' || tool === 'sam') {
      const layer = project.layers.find((l) => l.id === selectedLayerId);
      if (!layer) {
        st.setStatus("Sélectionnez d'abord le calque à découper (outil Sélection).", 'error');
        return;
      }
      if (busy) return;
      const mode = e.ctrlKey || e.metaKey ? 'sub' : e.shiftKey || tool === 'sam' ? 'add' : 'set';
      smartClick(wx - layer.x, wy - layer.y, layer.id, mode);
      return;
    }

    if (tool === 'lasso') {
      const layer = project.layers.find((l) => l.id === selectedLayerId);
      if (!layer) {
        st.setStatus("Sélectionnez d'abord le calque à découper (outil Sélection).", 'error');
        return;
      }
      if (lasso.length >= 3) {
        const [fx, fy] = lasso[0];
        if (Math.hypot(wx - layer.x - fx, wy - layer.y - fy) < 8 / view.zoom) {
          finishLasso();
          return;
        }
      }
      setLasso((p) => [...p, [wx - layer.x, wy - layer.y]]);
      return;
    }

    if (tool === 'bone') {
      const hit = pickBone(wx, wy);
      // clic sur un os existant (hors extrémité) : le sélectionner
      let hx = wx;
      let hy = wy;
      let parentId = st.selectedBoneId;
      const parent = project.bones.find((b) => b.id === parentId);
      if (parent && Math.hypot(wx - parent.tailX, wy - parent.tailY) < 12 / view.zoom) {
        hx = parent.tailX;
        hy = parent.tailY;
      } else if (hit) {
        st.select({ boneId: hit, layerId: null });
        return;
      }
      setDrag({ kind: 'newBone', hx, hy, x: wx, y: wy, parentId });
      return;
    }

    // outil sélection
    const boneId = pickBone(wx, wy);
    if (boneId) {
      st.select({ boneId, layerId: null });
      const pose = computePose(project, frame);
      const [cx, cy] = apply(pose.get(boneId)!, 0, 0);
      const tr = project.tracks[boneId];
      st.beginGesture();
      if (e.ctrlKey || e.metaKey) {
        setDrag({ kind: 'stretch', boneId, cx, cy, d0: Math.max(1, Math.hypot(wx - cx, wy - cy)), s0: evaluateTrack(tr?.scaleX ?? [], frame, 1) });
      } else if (e.shiftKey) {
        setDrag({ kind: 'translate', boneId, sx: wx, sy: wy, tx0: evaluateTrack(tr?.tx ?? [], frame), ty0: evaluateTrack(tr?.ty ?? [], frame) });
      } else {
        setDrag({ kind: 'rotate', boneId, cx, cy, a0: Math.atan2(wy - cy, wx - cx), v0: evaluateTrack(tr?.rotation ?? [], frame) });
      }
      return;
    }
    const layerId = pickLayer(wx, wy);
    if (!layerId) {
      // effets : d'abord celui déjà sélectionné, puis du plus en avant au plus en arrière
      const fx = [...(project.effects ?? [])].reverse();
      const cur = fx.find((e) => e.id === st.selectedEffectId);
      const hit = [cur, ...fx].find((e) => {
        if (!e) return false;
        const b = effectBounds(e);
        return wx >= b.x && wx <= b.x + b.w && wy >= b.y && wy <= b.y + b.h;
      });
      if (hit) {
        st.selectEffect(hit.id);
        st.beginGesture();
        setDrag({ kind: 'moveEffect', id: hit.id, sx: wx, sy: wy, x0: hit.x, y0: hit.y });
        return;
      }
      st.selectEffect(null);
    }
    st.select({ layerId, boneId: null });
    if (layerId) {
      const l = project.layers.find((x) => x.id === layerId)!;
      const m = layerTransform(project, layerId, computePose(project, frame));
      st.beginGesture();
      setDrag({ kind: 'moveLayer', layerId, sx: wx, sy: wy, x0: l.x, y0: l.y, inv: invert([m[0], m[1], m[2], m[3], 0, 0]) });
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const [wx, wy] = toWorld(e);
    if (tool === 'lasso') setHover([wx, wy]);
    if (!drag) return;
    const st = useEditor.getState();
    switch (drag.kind) {
      case 'pan':
        setView((v) => ({ ...v, x: drag.px + e.clientX - drag.sx, y: drag.py + e.clientY - drag.sy }));
        break;
      case 'newBone':
        setDrag({ ...drag, x: wx, y: wy });
        break;
      case 'rotate': {
        let delta = (Math.atan2(wy - drag.cy, wx - drag.cx) - drag.a0) * RAD;
        if (delta > 180) delta -= 360;
        if (delta < -180) delta += 360;
        let v = drag.v0 + delta;
        if (e.shiftKey) v = Math.round(v / 15) * 15;
        st.setBoneKey(drag.boneId, 'rotation', Math.round(v * 10) / 10);
        break;
      }
      case 'translate': {
        // translation exprimée dans l'espace parent : approximation suffisante pour une racine
        st.setBoneKey(drag.boneId, 'tx', Math.round(drag.tx0 + wx - drag.sx));
        st.setBoneKey(drag.boneId, 'ty', Math.round(drag.ty0 + wy - drag.sy));
        break;
      }
      case 'stretch': {
        const x = Math.max(0.1, Math.min(4, drag.s0 * (Math.hypot(wx - drag.cx, wy - drag.cy) / drag.d0)));
        const r = Math.round(x * 100) / 100;
        st.setBoneKey(drag.boneId, 'scaleX', r);
        st.setBoneKey(drag.boneId, 'scaleY', Math.round((1 / Math.sqrt(r)) * 100) / 100);
        break;
      }
      case 'moveEffect':
        st.updateEffect(drag.id, { x: Math.round(drag.x0 + wx - drag.sx), y: Math.round(drag.y0 + wy - drag.sy) });
        break;
      case 'moveLayer': {
        const [dx, dy] = apply(drag.inv, wx - drag.sx, wy - drag.sy);
        st.updateLayer(drag.layerId, { x: Math.round(drag.x0 + dx), y: Math.round(drag.y0 + dy) });
        break;
      }
    }
  };

  const onPointerUp = () => {
    const st = useEditor.getState();
    if (drag?.kind === 'newBone') {
      if (Math.hypot(drag.x - drag.hx, drag.y - drag.hy) > 6 / view.zoom) {
        st.addBone({ parentId: drag.parentId, headX: drag.hx, headY: drag.hy, tailX: drag.x, tailY: drag.y });
      }
    } else if (drag && drag.kind !== 'pan') {
      st.endGesture();
    }
    setDrag(null);
  };

  const onWheel = (e: React.WheelEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    const factor = Math.exp(-e.deltaY * 0.0015);
    setView((v) => {
      const zoom = Math.min(16, Math.max(0.05, v.zoom * factor));
      return { zoom, x: mx - ((mx - v.x) * zoom) / v.zoom, y: my - ((my - v.y) * zoom) / v.zoom };
    });
  };

  const hint =
    tool === 'bone'
      ? "Mode rig (pose de repos) — glissez pour créer un os. Sélectionnez un os puis partez de son extrémité pour créer un enfant."
      : tool === 'paint'
        ? 'Pot de peinture — cliquez dans une zone fermée par le trait : la couleur se pose sous le crayon (ombres gardées). Couleur et « fermer les trous » dans le panneau de droite.'
        : tool === 'wand'
        ? 'Baguette magique — cliquez une zone de couleur du calque sélectionné. Maj+clic ajoute, Ctrl+clic retire, Entrée découpe, Échap annule.'
        : tool === 'sam'
          ? `Découpe IA (SAM 2) — cliquez sur la forme : l’IA propose le contour. Ctrl+clic exclut une zone, Retour arrière enlève le dernier point, Entrée découpe.${busy ? ' · calcul…' : ''}`
          : tool === 'lasso'
        ? 'Découpe — cliquez autour d’une partie du calque sélectionné. Entrée ou clic sur le 1er point pour découper, Échap pour annuler.'
        : 'Glissez un os pour le tourner (clé auto sur l’image courante). Maj+glisser : déplacer / pas de 15°. Ctrl+glisser : étirer (squash & stretch). Molette : zoom. Alt+glisser : déplacer la vue.';

  return (
    <div className="viewport" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        style={{ width: size.w, height: size.h, cursor: tool === 'pan' ? 'grab' : tool === 'select' ? 'default' : 'crosshair' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => setHover(null)}
        onWheel={onWheel}
        onDoubleClick={() => (tool === 'lasso' ? finishLasso() : tool === 'wand' || tool === 'sam' ? finishSelection() : undefined)}
        data-testid="viewport"
      />
      <div className="viewport-hint">{hint}</div>
      <button className="fit-btn" onClick={fit} title="Ajuster à la fenêtre">⤢</button>
      {rigMode && <div className="rig-badge">Pose de repos</div>}
    </div>
  );
}
