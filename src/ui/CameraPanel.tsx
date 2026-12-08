import { CAMERA_PROPS, cameraAt, type CameraProp } from '../core/camera';
import { useEditor } from '../core/store';

const LABELS: Record<CameraProp, string> = { x: 'Centre X', y: 'Centre Y', zoom: 'Zoom', rotation: 'Rotation °' };
const STEPS: Record<CameraProp, number> = { x: 10, y: 10, zoom: 0.05, rotation: 1 };

/** Caméra 2D : travelling, zoom et roulis animés par clés ; les calques s'étagent en profondeur (parallaxe). */
export function CameraPanel() {
  const s = useEditor();
  const { project, frame } = s;
  const cam = cameraAt(project, frame);
  const keyed = (prop: CameraProp) => project.camera?.[prop].some((k) => k.frame === frame) ?? false;
  const anyKey = CAMERA_PROPS.some(keyed);
  return (
    <section data-testid="camera-panel">
      <h3>Caméra</h3>
      <p className="hint">
        Modifier une valeur pose une clé caméra à l’image {frame + 1}. Réglez la « profondeur » de chaque calque (0 = ciel fixe, 1 = personnages,
        1,5 = premier plan) pour la parallaxe. Cochez « Vue caméra » sous la timeline pour voir le cadrage final.
      </p>
      <div className="row">
        {CAMERA_PROPS.map((prop) => (
          <label key={prop} className={keyed(prop) ? 'keyed' : ''}>
            {LABELS[prop]}
            <input
              type="number"
              step={STEPS[prop]}
              value={Math.round(cam[prop] * 100) / 100}
              data-testid={`cam-${prop}`}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (Number.isFinite(v)) s.setCameraKey(prop, prop === 'zoom' ? Math.max(0.05, v) : v);
              }}
            />
          </label>
        ))}
      </div>
      <div className="row buttons">
        <button data-testid="cam-key" onClick={() => CAMERA_PROPS.forEach((p) => s.setCameraKey(p, cam[p]))} title="Fige le cadrage actuel sur cette image">
          Clé caméra ici
        </button>
        <button disabled={!anyKey} onClick={() => s.deleteCameraKeysAt(frame)}>
          Retirer la clé
        </button>
      </div>
    </section>
  );
}
