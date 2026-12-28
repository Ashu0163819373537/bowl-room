import { NODES, type NodePhotos, WIDE_CROP } from '../data/tourData';
import { type FrameMetrics, photoTargetWidth, resizerUrl } from '../utils/tourMath';

export interface SwitchWeights {
  lights: number;
  neon: number;
  lamps: number;
  decks: number;
  shutter: number;
}

export interface FilmRenderState {
  active: boolean;
  bitmapA: ImageBitmap | null;
  keyA: string;
  bitmapB: ImageBitmap | null;
  keyB: string;
  mix: number;
  photoBlend: number; // 0 = full film, 1 = full photo
  lightsOffFade: number; // 0..1 transformed dark film
}

interface NodeTextureSet {
  base?: WebGLTexture;
  lightsOff?: WebGLTexture;
  neonOff?: WebGLTexture;
  lampsOff?: WebGLTexture;
  decksOff?: WebGLTexture;
  shutterClosed?: WebGLTexture;
  lightsOffBoth?: WebGLTexture;
}

interface FilmSlot {
  key: string;
  tex: WebGLTexture;
  lastUsed: number;
}

const VERT_SRC = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision highp float;

uniform vec2 uView;
uniform vec2 uFrameSize;
uniform vec2 uCamCenter;
uniform vec2 uTilt;
uniform float uIsWide;
uniform vec4 uShutterRect; // x0, y0, x1, y1 in photo UV (top-left origin)

uniform sampler2D uTexBase;
uniform sampler2D uTexLights;
uniform sampler2D uTexNeon;
uniform sampler2D uTexLamps;
uniform sampler2D uTexDecks;
uniform sampler2D uTexShut;
uniform sampler2D uTexBoth;

uniform float uHasLights;
uniform float uHasNeon;
uniform float uHasLamps;
uniform float uHasDecks;
uniform float uHasShut;
uniform float uHasBoth;

uniform float uWLights;
uniform float uWNeon;
uniform float uWLamps;
uniform float uWDecks;
uniform float uWShut;

uniform sampler2D uFilmA;
uniform sampler2D uFilmB;
uniform float uFilmActive;
uniform float uFilmMix;
uniform float uPhotoBlend;
uniform float uFilmLightsOff;

uniform vec3 uPaper;

const vec2 CROP_MIN = vec2(${WIDE_CROP.x0.toFixed(6)}, ${WIDE_CROP.y0.toFixed(6)});
const vec2 CROP_MAX = vec2(${WIDE_CROP.x1.toFixed(6)}, ${WIDE_CROP.y1.toFixed(6)});

float edgeFade(vec2 uv) {
  vec2 d = max(vec2(0.0) - uv, uv - vec2(1.0));
  float dist = max(d.x, d.y);
  return smoothstep(0.0, 0.14, dist);
}

vec3 samplePhoto(vec2 uv) {
  vec2 cuv = clamp(uv, 0.0, 1.0);
  vec3 b = texture2D(uTexBase, cuv).rgb;
  vec3 q = b;

  // Shutter rectangle feather 0.006
  float rx = smoothstep(uShutterRect.x - 0.006, uShutterRect.x + 0.006, cuv.x)
           * (1.0 - smoothstep(uShutterRect.z - 0.006, uShutterRect.z + 0.006, cuv.x));
  float ry = smoothstep(uShutterRect.y - 0.006, uShutterRect.y + 0.006, cuv.y)
           * (1.0 - smoothstep(uShutterRect.w - 0.006, uShutterRect.w + 0.006, cuv.y));
  float inShut = rx * ry;

  // Fresh decks replaces outside shutter rect; Shutter replaces inside shutter rect
  float repDecks = uWDecks * (1.0 - inShut) * uHasDecks;
  float repShut = uWShut * inShut * uHasShut;
  if (uHasDecks > 0.5 && repDecks > 0.0001) {
    q = mix(q, texture2D(uTexDecks, cuv).rgb, repDecks);
  }
  if (uHasShut > 0.5 && repShut > 0.0001) {
    q = mix(q, texture2D(uTexShut, cuv).rgb, repShut);
  }
  float replaced = clamp(repDecks + repShut, 0.0, 1.0);

  // Floodlights: mix to lights-off photo (or lights-off + decks gone / shutter closed where replaced)
  if (uHasLights > 0.5 && uWLights > 0.0001) {
    vec3 lOff = texture2D(uTexLights, cuv).rgb;
    if (uHasBoth > 0.5 && replaced > 0.0001) {
      lOff = mix(lOff, texture2D(uTexBoth, cuv).rgb, replaced);
    }
    q = mix(q, lOff, uWLights);
  }

  // Multiply Neon sign and Street lamps, masked inside closed shutter to avoid speckles
  float multMask = 1.0 - (uWShut * uHasShut * inShut);
  if (uHasNeon > 0.5 && uWNeon > 0.0001) {
    vec3 nCol = texture2D(uTexNeon, cuv).rgb;
    vec3 ratio = (nCol + 0.012) / (b + 0.012);
    q = mix(q, clamp(q * ratio, 0.0, 1.4), uWNeon * multMask);
  }
  if (uHasLamps > 0.5 && uWLamps > 0.0001) {
    vec3 pCol = texture2D(uTexLamps, cuv).rgb;
    vec3 ratio = (pCol + 0.012) / (b + 0.012);
    q = mix(q, clamp(q * ratio, 0.0, 1.4), uWLamps * multMask);
  }

  return clamp(q, 0.0, 1.0);
}

vec3 sampleFilm(vec2 fuv) {
  vec2 cuv = clamp(fuv, 0.0, 1.0);
  vec3 cA = texture2D(uFilmA, cuv).rgb;
  vec3 cB = texture2D(uFilmB, cuv).rgb;
  vec3 c = mix(cA, cB, clamp(uFilmMix, 0.0, 1.0));

  if (uFilmLightsOff > 0.001) {
    mat3 M = mat3(
      0.591, -0.094,  0.078,
      0.121,  0.859, -0.111,
     -0.079, -0.035,  0.840
    );
    vec3 off = vec3(-0.048, -0.005, 0.023);
    float neonKeep = smoothstep(0.35, 0.62, c.r - c.b);
    vec3 dark = clamp(M * c + off, 0.0, 1.0);
    c = mix(c, dark, uFilmLightsOff * (1.0 - neonKeep));
  }
  return c;
}

void main() {
  // Top-left origin screen coordinates
  vec2 px = vec2(gl_FragCoord.x, uView.y - gl_FragCoord.y);
  vec2 p = (px - uView * 0.5) / uFrameSize;

  // Subtle drag tilt on model views
  float denom = 1.0 + p.x * uTilt.x + p.y * uTilt.y;
  p = p / max(0.65, denom);

  // Frame UV (16:9, top-left origin)
  vec2 fuv = p + uCamCenter;

  // Photo UV (21:9 wide crop or exact 16:9)
  vec2 puv = mix(fuv, mix(CROP_MIN, CROP_MAX, fuv), uIsWide);

  vec3 col;
  float fade;

  if (uFilmActive > 0.5) {
    vec3 fCol = sampleFilm(fuv);
    float fFade = edgeFade(fuv);
    fCol = mix(fCol, uPaper, fFade);

    if (uPhotoBlend > 0.001) {
      vec3 phCol = samplePhoto(puv);
      float pFade = edgeFade(puv);
      phCol = mix(phCol, uPaper, pFade);
      col = mix(fCol, phCol, uPhotoBlend);
      fade = 0.0;
    } else {
      col = fCol;
      fade = 0.0;
    }
  } else {
    col = samplePhoto(puv);
    fade = edgeFade(puv);
    col = mix(col, uPaper, fade);
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

type PhotoSlotKey = keyof NodePhotos;
const PHOTO_SLOTS: PhotoSlotKey[] = [
  'base',
  'lightsOff',
  'neonOff',
  'lampsOff',
  'decksOff',
  'shutterClosed',
  'lightsOffBoth',
];

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(s) || 'Shader compile failed');
  }
  return s;
}

function configureTexture(gl: WebGLRenderingContext, tex: WebGLTexture): void {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
}

export class WebGLTourScene {
  private canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext;
  private program: WebGLProgram;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private fallbackTex: WebGLTexture;
  private nodeTextures = new Map<number, NodeTextureSet>();
  private fetchedImages = new Map<string, HTMLImageElement>();
  private loadingUrls = new Set<string>();
  private uploadQueue: Array<{ nodeId: number; slot: PhotoSlotKey; url: string }> = [];
  private filmSlots: FilmSlot[] = [];
  private filmClock = 0;
  private disposed = false;
  private width = 1;
  private height = 1;
  private isSmall = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) {
      throw new Error('WebGL 1 unavailable');
    }
    this.gl = gl;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog) || 'Program link failed');
    }
    this.program = prog;
    gl.useProgram(prog);

    // Full-screen triangle
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    // Cache uniform locations
    const names = [
      'uView', 'uFrameSize', 'uCamCenter', 'uTilt', 'uIsWide', 'uShutterRect',
      'uTexBase', 'uTexLights', 'uTexNeon', 'uTexLamps', 'uTexDecks', 'uTexShut', 'uTexBoth',
      'uHasLights', 'uHasNeon', 'uHasLamps', 'uHasDecks', 'uHasShut', 'uHasBoth',
      'uWLights', 'uWNeon', 'uWLamps', 'uWDecks', 'uWShut',
      'uFilmA', 'uFilmB', 'uFilmActive', 'uFilmMix', 'uPhotoBlend', 'uFilmLightsOff',
      'uPaper',
    ];
    for (const n of names) {
      this.uniforms[n] = gl.getUniformLocation(prog, n);
    }

    // Bind texture units
    gl.uniform1i(this.uniforms.uTexBase, 0);
    gl.uniform1i(this.uniforms.uTexLights, 1);
    gl.uniform1i(this.uniforms.uTexNeon, 2);
    gl.uniform1i(this.uniforms.uTexLamps, 3);
    gl.uniform1i(this.uniforms.uTexDecks, 4);
    gl.uniform1i(this.uniforms.uTexShut, 5);
    gl.uniform1i(this.uniforms.uTexBoth, 6);
    gl.uniform1i(this.uniforms.uFilmA, 7);
    gl.uniform1i(this.uniforms.uFilmB, 8);
    gl.uniform3f(this.uniforms.uPaper, 0.91, 0.898, 0.86);

    // 1×1 paper fallback texture
    this.fallbackTex = gl.createTexture()!;
    configureTexture(gl, this.fallbackTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([232, 229, 219, 255])
    );

    // Eight reusable film textures so each frame uploads once
    for (let i = 0; i < 8; i++) {
      const t = gl.createTexture()!;
      configureTexture(gl, t);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([232, 229, 219, 255])
      );
      this.filmSlots.push({ key: '', tex: t, lastUsed: 0 });
    }
  }

  resize(cssW: number, cssH: number): void {
    this.isSmall = cssW <= 820;
    const dpr = Math.min(window.devicePixelRatio || 1, this.isSmall ? 2 : 1.5);
    const w = Math.max(1, Math.round(cssW * dpr));
    const h = Math.max(1, Math.round(cssH * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.width = w;
    this.height = h;
    this.gl.viewport(0, 0, w, h);
  }

  loadInitialBase(nodeId: number, onReady: () => void, onProgress?: (p: number) => void): void {
    const def = NODES[nodeId];
    if (!def) {
      onReady();
      return;
    }
    const targetW = photoTargetWidth(window.innerWidth, window.innerHeight);
    const url = resizerUrl(def.photos.base, targetW, 86);
    onProgress?.(0.25);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      if (this.disposed) return;
      onProgress?.(0.95);
      this.fetchedImages.set(url, img);
      this.uploadNodeTexture(nodeId, 'base', img);
      onReady();
    };
    img.onerror = () => {
      // Fall back to direct URL if resizer fails
      const fallbackImg = new Image();
      fallbackImg.crossOrigin = 'anonymous';
      fallbackImg.onload = () => {
        if (this.disposed) return;
        this.fetchedImages.set(url, fallbackImg);
        this.uploadNodeTexture(nodeId, 'base', fallbackImg);
        onReady();
      };
      fallbackImg.onerror = () => onReady();
      fallbackImg.src = def.photos.base;
    };
    img.src = url;
  }

  /** Starts background fetching of remaining photos, prioritizing base photos or full node */
  preloadNode(nodeId: number, baseOnly = false): void {
    const def = NODES[nodeId];
    if (!def) return;
    const targetW = photoTargetWidth(window.innerWidth, window.innerHeight);
    const slots: PhotoSlotKey[] = baseOnly ? ['base'] : PHOTO_SLOTS;

    for (const slot of slots) {
      const raw = def.photos[slot];
      if (!raw) continue;
      const set = this.nodeTextures.get(nodeId);
      if (set && set[slot]) continue;

      const url = resizerUrl(raw, targetW, 86);
      if (this.fetchedImages.has(url)) {
        const queued = this.uploadQueue.some((q) => q.nodeId === nodeId && q.slot === slot);
        if (!queued) this.uploadQueue.push({ nodeId, slot, url });
        continue;
      }
      if (this.loadingUrls.has(url)) continue;
      this.loadingUrls.add(url);

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => {
        this.loadingUrls.delete(url);
        if (this.disposed) return;
        this.fetchedImages.set(url, img);
        this.uploadQueue.push({ nodeId, slot, url });
      };
      img.onerror = () => {
        // Direct URL fallback
        const direct = new Image();
        direct.crossOrigin = 'anonymous';
        direct.onload = () => {
          this.loadingUrls.delete(url);
          if (this.disposed) return;
          this.fetchedImages.set(url, direct);
          this.uploadQueue.push({ nodeId, slot, url });
        };
        direct.onerror = () => {
          this.loadingUrls.delete(url);
        };
        direct.src = raw;
      };
      img.src = url;
    }
  }

  /** Uploads at most ONE queued photo texture, prioritizing preferred node's base texture */
  flushOnePendingUpload(preferredNodeId: number): boolean {
    if (this.uploadQueue.length === 0) return false;
    let idx = this.uploadQueue.findIndex((q) => q.nodeId === preferredNodeId && q.slot === 'base');
    if (idx === -1) idx = this.uploadQueue.findIndex((q) => q.slot === 'base');
    if (idx === -1) idx = this.uploadQueue.findIndex((q) => q.nodeId === preferredNodeId);
    if (idx === -1) idx = 0;
    const item = this.uploadQueue.splice(idx, 1)[0];
    const img = this.fetchedImages.get(item.url);
    if (!img) return false;
    this.uploadNodeTexture(item.nodeId, item.slot, img);
    return true;
  }

  hasPendingUploads(): boolean {
    return this.uploadQueue.length > 0;
  }

  hasBaseTexture(nodeId: number): boolean {
    return Boolean(this.nodeTextures.get(nodeId)?.base);
  }

  private uploadNodeTexture(nodeId: number, slot: PhotoSlotKey, img: HTMLImageElement): void {
    const gl = this.gl;
    let set = this.nodeTextures.get(nodeId);
    if (!set) {
      set = {};
      this.nodeTextures.set(nodeId, set);
    }
    if (set[slot]) return;
    const tex = gl.createTexture()!;
    configureTexture(gl, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    set[slot] = tex;
  }

  private bindFilmBitmap(key: string, bitmap: ImageBitmap | null): WebGLTexture {
    if (!bitmap) return this.fallbackTex;
    const gl = this.gl;
    const existing = this.filmSlots.find((s) => s.key === key);
    if (existing) {
      existing.lastUsed = ++this.filmClock;
      return existing.tex;
    }
    // Reuse least recently used slot
    let lru = this.filmSlots[0];
    for (const s of this.filmSlots) {
      if (s.lastUsed < lru.lastUsed) lru = s;
    }
    lru.key = key;
    lru.lastUsed = ++this.filmClock;
    gl.bindTexture(gl.TEXTURE_2D, lru.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    return lru.tex;
  }

  render(
    nodeId: number,
    metrics: FrameMetrics,
    camOffsetX: number,
    camOffsetY: number,
    tiltX: number,
    tiltY: number,
    weights: SwitchWeights,
    film: FilmRenderState
  ): void {
    const gl = this.gl;
    const def = NODES[nodeId];
    const set = this.nodeTextures.get(nodeId) || {};
    const dprScale = this.width / Math.max(1, metrics.viewW);

    gl.uniform2f(this.uniforms.uView, this.width, this.height);
    gl.uniform2f(this.uniforms.uFrameSize, metrics.frameW * dprScale, metrics.frameH * dprScale);
    gl.uniform2f(this.uniforms.uCamCenter, 0.5 + camOffsetX, 0.5 + camOffsetY);
    gl.uniform2f(this.uniforms.uTilt, tiltX, tiltY);
    gl.uniform1f(this.uniforms.uIsWide, def && def.isWide ? 1 : 0);

    const sr = def?.shutterRect ?? [2, 2, 2, 2];
    gl.uniform4f(this.uniforms.uShutterRect, sr[0], sr[1], sr[2], sr[3]);

    const bindSlot = (unit: number, tex: WebGLTexture | undefined, hasUniform: string) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex ?? this.fallbackTex);
      gl.uniform1f(this.uniforms[hasUniform], tex ? 1 : 0);
    };

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, set.base ?? this.fallbackTex);
    bindSlot(1, set.lightsOff, 'uHasLights');
    bindSlot(2, set.neonOff, 'uHasNeon');
    bindSlot(3, set.lampsOff, 'uHasLamps');
    bindSlot(4, set.decksOff, 'uHasDecks');
    bindSlot(5, set.shutterClosed, 'uHasShut');
    bindSlot(6, set.lightsOffBoth, 'uHasBoth');

    gl.uniform1f(this.uniforms.uWLights, weights.lights);
    gl.uniform1f(this.uniforms.uWNeon, weights.neon);
    gl.uniform1f(this.uniforms.uWLamps, weights.lamps);
    gl.uniform1f(this.uniforms.uWDecks, weights.decks);
    gl.uniform1f(this.uniforms.uWShut, weights.shutter);

    if (film.active && (film.bitmapA || film.bitmapB)) {
      const texA = this.bindFilmBitmap(film.keyA, film.bitmapA ?? film.bitmapB);
      const texB = this.bindFilmBitmap(film.keyB, film.bitmapB ?? film.bitmapA);
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, texA);
      gl.activeTexture(gl.TEXTURE8);
      gl.bindTexture(gl.TEXTURE_2D, texB);
      gl.uniform1f(this.uniforms.uFilmActive, 1);
      gl.uniform1f(this.uniforms.uFilmMix, film.mix);
      gl.uniform1f(this.uniforms.uPhotoBlend, set.base ? film.photoBlend : 0);
      gl.uniform1f(this.uniforms.uFilmLightsOff, film.lightsOffFade);
    } else {
      gl.uniform1f(this.uniforms.uFilmActive, 0);
      gl.uniform1f(this.uniforms.uFilmMix, 0);
      gl.uniform1f(this.uniforms.uPhotoBlend, 1);
      gl.uniform1f(this.uniforms.uFilmLightsOff, 0);
    }

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose(): void {
    this.disposed = true;
    const gl = this.gl;
    for (const set of this.nodeTextures.values()) {
      for (const k of PHOTO_SLOTS) {
        if (set[k]) gl.deleteTexture(set[k]!);
      }
    }
    this.nodeTextures.clear();
    for (const s of this.filmSlots) {
      gl.deleteTexture(s.tex);
    }
    gl.deleteTexture(this.fallbackTex);
    gl.deleteProgram(this.program);
  }
}
