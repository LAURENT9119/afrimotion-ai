import type { Mesh } from './mesh';

/**
 * Rendu des maillages par WebGL : un seul passage texturé, sans jointures visibles
 * entre triangles (le rendu Canvas 2D triangle par triangle laisse des hachures).
 * Le résultat est recopié dans le contexte 2D courant.
 */

let gl: WebGLRenderingContext | null = null;
let canvas: HTMLCanvasElement | null = null;
let prog: WebGLProgram | null = null;
let failed = false;
const textures = new Map<CanvasImageSource, WebGLTexture>();

const VS = `
attribute vec2 aPos; attribute vec2 aUv;
uniform vec2 uSize; varying vec2 vUv;
void main() {
  vec2 p = aPos / uSize * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
  vUv = aUv;
}`;
const FS = `
precision mediump float;
uniform sampler2D uTex; uniform float uAlpha; varying vec2 vUv;
void main() { gl_FragColor = texture2D(uTex, vUv) * uAlpha; }`;

function init(): boolean {
  if (gl) return true;
  if (failed || typeof document === 'undefined') return false;
  canvas = document.createElement('canvas');
  gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true });
  if (!gl) {
    failed = true;
    return false;
  }
  const sh = (type: number, src: string) => {
    const s = gl!.createShader(type)!;
    gl!.shaderSource(s, src);
    gl!.compileShader(s);
    return s;
  };
  prog = gl.createProgram()!;
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    failed = true;
    gl = null;
    return false;
  }
  gl.useProgram(prog);
  gl.getExtension('OES_element_index_uint');
  return true;
}

function texture(img: CanvasImageSource): WebGLTexture {
  let t = textures.get(img);
  if (t) return t;
  t = gl!.createTexture()!;
  gl!.bindTexture(gl!.TEXTURE_2D, t);
  gl!.pixelStorei(gl!.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, img as TexImageSource);
  for (const [p, v] of [
    [gl!.TEXTURE_MIN_FILTER, gl!.LINEAR],
    [gl!.TEXTURE_MAG_FILTER, gl!.LINEAR],
    [gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE],
    [gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE],
  ])
    gl!.texParameteri(gl!.TEXTURE_2D, p, v);
  textures.set(img, t);
  return t;
}

/** Vrai si le maillage a été dessiné ; faux si WebGL n'est pas disponible. */
export function drawMeshGL(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  mesh: Mesh,
  world: Float32Array,
  iw: number,
  ih: number,
  alpha: number,
): boolean {
  if (!init()) return false;
  const g = gl!;
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  if (canvas!.width !== W || canvas!.height !== H) {
    canvas!.width = W;
    canvas!.height = H;
  }
  // coordonnées monde -> pixels du canvas cible
  const m = ctx.getTransform();
  const nv = world.length / 2;
  const data = new Float32Array(nv * 4);
  for (let v = 0; v < nv; v++) {
    const x = world[v * 2];
    const y = world[v * 2 + 1];
    data[v * 4] = m.a * x + m.c * y + m.e;
    data[v * 4 + 1] = m.b * x + m.d * y + m.f;
    data[v * 4 + 2] = mesh.verts[v * 2] / iw;
    data[v * 4 + 3] = mesh.verts[v * 2 + 1] / ih;
  }
  g.viewport(0, 0, W, H);
  g.clearColor(0, 0, 0, 0);
  g.clear(g.COLOR_BUFFER_BIT);
  g.enable(g.BLEND);
  g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
  const vb = g.createBuffer();
  g.bindBuffer(g.ARRAY_BUFFER, vb);
  g.bufferData(g.ARRAY_BUFFER, data, g.STREAM_DRAW);
  const ib = g.createBuffer();
  g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, ib);
  g.bufferData(g.ELEMENT_ARRAY_BUFFER, mesh.tris, g.STREAM_DRAW);
  const aPos = g.getAttribLocation(prog!, 'aPos');
  const aUv = g.getAttribLocation(prog!, 'aUv');
  g.enableVertexAttribArray(aPos);
  g.enableVertexAttribArray(aUv);
  g.vertexAttribPointer(aPos, 2, g.FLOAT, false, 16, 0);
  g.vertexAttribPointer(aUv, 2, g.FLOAT, false, 16, 8);
  g.uniform2f(g.getUniformLocation(prog!, 'uSize'), W, H);
  g.uniform1f(g.getUniformLocation(prog!, 'uAlpha'), 1);
  g.activeTexture(g.TEXTURE0);
  g.bindTexture(g.TEXTURE_2D, texture(img));
  g.uniform1i(g.getUniformLocation(prog!, 'uTex'), 0);
  g.drawElements(g.TRIANGLES, mesh.tris.length, g.UNSIGNED_INT, 0);
  g.deleteBuffer(vb);
  g.deleteBuffer(ib);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.drawImage(canvas!, 0, 0);
  ctx.restore();
  return true;
}
