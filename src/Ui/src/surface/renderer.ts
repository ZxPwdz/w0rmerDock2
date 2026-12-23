import type { Theme } from '../theme/theme';
import { fragment, vertex } from './shader';

/** Where the body lies on its canvas, in CSS pixels. */
export interface Body { x: number; y: number; width: number; height: number }

export interface Wallpaper { image: HTMLImageElement; width: number; height: number }

export interface Scene {
  theme: Theme;
  body: Body;
  /** Seconds. */
  time: number;
  /** Relative to the centre of the body; "near" fades from 0 to 1 while the mouse is there. */
  mouse: { x: number; y: number; near: number };
  wallpaper: Wallpaper | null;
  /** Canvas corner on the wallpaper picture. */
  origin: { x: number; y: number };
}

const order = {
  shape: ['round', 'squircle', 'cut'],
  material: ['solid', 'glass', 'carbon', 'metal'],
  pattern: ['none', 'grid', 'hex', 'lines', 'dots'],
} as const;

export function rgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16) || 0;
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** The part of the shader's input that only changes with the look. */
export function themeUniforms(t: Theme): Record<string, number | number[]> {
  return {
    uAccent: rgb(t.accent), uAccent2: rgb(t.accent2), uFlow: t.accentFlow === 'down' ? 1 : 0, uCycle: t.cycle,
    uHeat: t.heat,
    uShape: order.shape.indexOf(t.shape), uRadius: t.radius, uShadow: t.shadow,
    uMaterial: order.material.indexOf(t.material),
    uFillTop: rgb(t.fillTop), uFillBottom: rgb(t.fillBottom), uFillOpacity: t.fillOpacity, uFillTint: t.fillTint,
    uPattern: order.pattern.indexOf(t.pattern), uPatternStrength: t.patternStrength,
    uBend: t.bend, uFringe: t.fringe,
    uFrame: t.frame, uFrameTop: rgb(t.frameTop), uFrameBottom: rgb(t.frameBottom),
    uFrameTint: t.frameTint, uBevel: t.bevel, uBrushed: t.brushed, uRivets: t.rivets,
    uLightTop: t.lightTop, uLightBottom: t.lightBottom, uLightSides: t.lightSides, uFocus: t.focus, uSheen: t.sheen,
    uGlow: t.glow, uGlowStrength: t.glowStrength, uInnerGlow: t.innerGlow, uInnerEnds: t.innerEnds,
    uBreathe: t.breathe,
    uBrackets: t.brackets,
    uRunner: t.runner, uScan: t.scan, uEnergy: t.energy, uEmbers: t.embers,
  };
}

/** One WebGL canvas that can draw any look. */
export class SurfaceRenderer {
  private gl: WebGL2RenderingContext | null = null;
  private uniforms = new Map<string, { at: WebGLUniformLocation; type: number }>();
  private wallTexture: WebGLTexture | null = null;
  private wallKey = '';
  private look: Theme | null = null;

  constructor(private readonly canvas: HTMLCanvasElement | OffscreenCanvas, onRestored?: () => void) {
    this.start();
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.gl = null; });
    canvas.addEventListener('webglcontextrestored', () => { this.start(); onRestored?.(); });
  }

  get works() { return this.gl !== null; }

  private start() {
    const gl = this.canvas.getContext('webgl2', {
      alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power',
    }) as WebGL2RenderingContext | null;
    if (!gl) return;

    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader');
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link');
    gl.useProgram(program);

    // One triangle large enough to cover the canvas.
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, 'corner');
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

    this.uniforms.clear();
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const { name, type } = gl.getActiveUniform(program, i)!;
      this.uniforms.set(name, { at: gl.getUniformLocation(program, name)!, type });
    }

    this.wallTexture = gl.createTexture();
    this.wallKey = '';
    this.look = null;
    this.gl = gl;
  }

  private set(values: Record<string, number | number[]>) {
    const gl = this.gl!;
    for (const [name, value] of Object.entries(values)) {
      const uniform = this.uniforms.get(name);
      if (!uniform) continue; // the compiler dropped it
      const v = typeof value === 'number' ? [value] : value;
      if (uniform.type === gl.FLOAT) gl.uniform1fv(uniform.at, v);
      else if (uniform.type === gl.FLOAT_VEC2) gl.uniform2fv(uniform.at, v);
      else if (uniform.type === gl.FLOAT_VEC3) gl.uniform3fv(uniform.at, v);
      else gl.uniform4fv(uniform.at, v);
    }
  }

  /** Blurs the wallpaper once and hands it to the graphics card; redone only when the picture or the blur changes. */
  private loadWallpaper(wall: Wallpaper, blur: number) {
    const key = `${wall.image.src}|${blur}`;
    if (key === this.wallKey) return;
    this.wallKey = key;
    const gl = this.gl!;
    const scale = blur >= 8 ? 0.5 : 1; // nobody can tell once it is blurred
    const copy = new OffscreenCanvas(Math.ceil(wall.width * scale), Math.ceil(wall.height * scale));
    const c = copy.getContext('2d')!;
    // Drawn slightly too large first, or the blur would fade in darkness at the borders.
    c.drawImage(wall.image, 0, 0, copy.width, copy.height);
    if (blur > 0) {
      c.filter = `blur(${blur * scale}px)`;
      c.drawImage(wall.image, 0, 0, copy.width, copy.height);
    }
    gl.bindTexture(gl.TEXTURE_2D, this.wallTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, copy);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /** Draws the scene on a canvas of this size (CSS pixels). */
  draw(width: number, height: number, dpr: number, scene: Scene) {
    const gl = this.gl;
    if (!gl) return;
    const w = Math.max(1, Math.round(width * dpr)), h = Math.max(1, Math.round(height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) Object.assign(this.canvas, { width: w, height: h });
    gl.viewport(0, 0, w, h);

    const { theme, body, wallpaper } = scene;
    const useWall = theme.material === 'glass' && wallpaper;
    if (useWall) this.loadWallpaper(wallpaper, theme.blur);
    if (theme !== this.look) this.set(themeUniforms((this.look = theme)));
    this.set({
      uCanvas: [w / dpr, h / dpr], uDpr: dpr, uTime: scene.time,
      uBody: [body.x + body.width / 2, body.y + body.height / 2, body.width / 2, body.height / 2],
      uMouse: [scene.mouse.x, scene.mouse.y, scene.mouse.near],
      uHasWall: useWall ? 1 : 0,
      uWallAt: useWall ? [scene.origin.x, scene.origin.y, wallpaper.width, wallpaper.height] : [0, 0, 1, 1],
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose() {
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
    this.gl = null;
  }
}
