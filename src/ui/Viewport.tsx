import { useCallback, useEffect, useRef, useState } from 'react';
import { cameraMatrix, hasCamera } from '../core/camera';
import { cutPolygon, isOpaqueAt } from '../core/cut';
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
  const [hover, setHover] = useState<[number, number] | null>(null);
  const [, force] = useState(0);
  const fitted = useRef<string>('');

  const s = useEditor();
  const { project, frame, tool, selectedBoneId, selectedLayerId, onionSkin, cameraView } = s;
  const rigMode = tool === 'bone' || tool === 'lasso';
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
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
        onDoubleClick={() => tool === 'lasso' && finishLasso()}
        data-testid="viewport"
      />
      <div className="viewport-hint">{hint}</div>
      <button className="fit-btn" onClick={fit} title="Ajuster à la fenêtre">⤢</button>
      {rigMode && <div className="rig-badge">Pose de repos</div>}
    </div>
  );
}
