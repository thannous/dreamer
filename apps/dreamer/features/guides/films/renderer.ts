import { FRAGMENT } from './coast';
import { createInterior } from './interiors';
import type { FilmId } from './copy';

const VERTEX = `
attribute vec2 point;
void main() { gl_Position = vec4(point, 0., 1.); }
`;

// One reusable, tileable noise texture. Every replay and every seek returns to
// exactly the same shot. Nothing comes from the network or the dream journal.
function noiseTile() {
  let seed = 420;
  const tile = new Uint8Array(256 * 256);
  for (let i = 0; i < tile.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    tile[i] = seed >>> 24;
  }
  return tile;
}

export function createScene(canvas: HTMLCanvasElement, film: FilmId) {
  if (film === 'exam' || film === 'awakening') return createInterior(canvas, film);
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false });
  if (!gl) throw new Error('WebGL unavailable');
  const program = gl.createProgram();
  if (!program) throw new Error('Program unavailable');
  const vertices = gl.createBuffer();
  const texture = gl.createTexture();
  const dispose = () => {
    gl.useProgram(null);
    gl.deleteBuffer(vertices);
    gl.deleteTexture(texture);
    gl.deleteProgram(program);
  };

  const attach = (type: number, source: string) => {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('Shader unavailable');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  };

  try {
    if (!vertices || !texture) throw new Error('Buffer unavailable');
    attach(gl.VERTEX_SHADER, VERTEX);
    attach(gl.FRAGMENT_SHADER, FRAGMENT);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || 'Scene unavailable');
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const point = gl.getAttribLocation(program, 'point');
    gl.enableVertexAttribArray(point);
    gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 256, 256, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, noiseTile());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.uniform1i(gl.getUniformLocation(program, 'story'), { memory: 0, meaning: 1, patterns: 2 }[film]);
    const time = gl.getUniformLocation(program, 'time');
    const size = gl.getUniformLocation(program, 'size');
    return {
      draw(ms: number) {
        gl.uniform1f(time, ms / 1000);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
      resize() {
        const { clientWidth: w, clientHeight: h } = canvas;
        if (!w || !h) return;
        // Bound fragment work on high-density phones and wide desktop screens.
        const ratio = Math.min(window.devicePixelRatio || 1, 800 / Math.max(w, h));
        const width = Math.round(w * ratio);
        const height = Math.round(h * ratio);
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(size, canvas.width, canvas.height);
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
