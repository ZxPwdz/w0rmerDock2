import { crest, isFramed, type Theme } from '../theme/theme';
import { fragment, vertex } from './shader';

/** Where the body lies on its canvas, in CSS pixels. */
export interface Body { x: number; y: number; width: number; height: number }

export interface Wallpaper { image: HTMLImageElement; width: number; height: number }

export interface Scene {
  theme: Theme;
  /** Size of the dock: 1 is the size the looks were designed at. */
  scale: number;
  body: Body;
  /** Seconds. */
  time: number;
  /** Relative to the centre of the body; "near" fades from 0 to 1 while the mouse is there. */
  mouse: { x: number; y: number; near: number };
  /** The lamp that follows the icons: where it is, and how far it has gone to one. */
  spot?: { x: number; near: number };
  /** Where an icon was clicked, and the seconds since. */
  pulse?: { x: number; age: number } | null;
  wallpaper: Wallpaper | null;
  /** Canvas corner on the wallpaper picture. */
  origin: { x: number; y: number };
}

const order = {
  shape: ['round', 'squircle', 'cut'],
  material: ['solid', 'glass', 'carbon', 'metal'],
  pattern: ['none', 'grid', 'hex', 'lines', 'dots', 'screen'],
  ends: ['none', 'armour', 'steel', 'blade', 'casing', 'corners', 'terminal', 'spear', 'arrow', 'lens', 'core', 'beat', 'crown'],
  mark: ['none', 'slashes', 'dots', 'prompt', 'meter'],
} as const;

export function rgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16) || 0;
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** The parts of the shader a look is made of. Its program holds nothing else. */
export function parts(t: Theme): Record<string, number> {
  const ends = order.ends.indexOf(t.ends), metalEnds = ends >= 1 && ends <= 4, framed = isFramed(t);
  return {
    SHAPE: order.shape.indexOf(t.shape),
    MATERIAL: order.material.indexOf(t.material),
    PATTERN: t.patternStrength > 0 ? order.pattern.indexOf(t.pattern) : 0,
    ENDS: ends,
    MARK_LEFT: order.mark.indexOf(t.markLeft),
    MARK_RIGHT: order.mark.indexOf(t.markRight),
    SHADOW: +(t.shadow > 0), GLOW: +(t.glow > 0 && t.glowStrength > 0 && !framed), INNER: +(t.innerGlow > 0),
    CREST: +(framed && crest(t) !== null), ROOM: +(framed && t.logoRoom >= 60),
    FRAME: +(t.frame > 0 && !framed), BRUSHED: +(t.brushed > 0 && ((t.frame > 0 && !framed) || metalEnds)), RIVETS: +(t.rivets > 0),
    BRACKETS: +(t.brackets > 0), STRIPS: +(t.strips > 0), GUIDE: +(t.guide > 0), PULSE: +(t.pulse > 0),
    CYCLE: +(t.cycle > 0), RUNNER: +(t.runner > 0), SCAN: +(t.scan > 0),
    PLASMA: +(t.energy > 0), SPARKS: +(t.embers > 0), VEILS: +(t.veils > 0), ELECTRIC: +(t.electric > 0), RAIN: +(t.rain > 0),
  };
}

/** The part of the shader's input that only changes with the look. */
export function themeUniforms(t: Theme): Record<string, number | number[]> {
  return {
    uAccent: rgb(t.accent), uAccent2: rgb(t.accent2), uFlow: t.accentFlow === 'down' ? 1 : 0, uCycle: t.cycle,
    uHeat: t.heat,
    uRadius: t.radius, uShadow: t.shadow,
    uFillTop: rgb(t.fillTop), uFillBottom: rgb(t.fillBottom), uFillOpacity: t.fillOpacity, uFillTint: t.fillTint,
    uPatternStrength: t.patternStrength,
    uBend: t.bend, uFringe: t.fringe,
    uFrame: t.frame, uFrameTop: rgb(t.frameTop), uFrameBottom: rgb(t.frameBottom),
    uFrameTint: t.frameTint, uBevel: t.bevel, uBrushed: t.brushed, uRivets: t.rivets,
    uEnd: Math.max(48, t.padX), // the ends fill the space beside the icons
    uRoom: t.logoRoom + t.padX,
    uLightTop: t.lightTop, uLightBottom: t.lightBottom, uLightSides: t.lightSides, uFocus: t.focus, uSheen: t.sheen,
    uGlow: t.glow, uGlowStrength: t.glowStrength, uInnerGlow: t.innerGlow, uInnerEnds: t.innerEnds,
    uBreathe: t.breathe,
    uBrackets: t.brackets, uStrips: t.strips, uGuide: t.guide, uPulseStrength: t.pulse,
    uRunner: t.runner, uScan: t.scan, uEnergy: t.energy, uEmbers: t.embers,
    uVeils: t.veils, uElectric: t.electric, uRain: t.rain,
  };
}

interface Program {
  program: WebGLProgram;
  /** Filled in once the graphics card is done with it. */
  uniforms: Map<string, { at: WebGLUniformLocation; type: number }> | null;
  /** The look its settings were last taken from. */
  look: Theme | null;
}

/** One WebGL canvas that can draw any look. */
export class SurfaceRenderer {
  private gl: WebGL2RenderingContext | null = null;
  private programs = new Map<string, Program>();
  /** What was drawn last: it stays on screen while the program for another look is being prepared. */
  private shown: { program: Program; theme: Theme } | null = null;
  private inBackground: KHR_parallel_shader_compile | null = null;
  private wallTexture: WebGLTexture | null = null;
  private wallKey = '';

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

    // One triangle large enough to cover the canvas.
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.inBackground = gl.getExtension('KHR_parallel_shader_compile');
    this.programs.clear();
    this.shown = null;
    this.wallTexture = gl.createTexture();
    this.wallKey = '';
    this.gl = gl;
  }

  /** The program for a look, or null while the graphics card is still preparing it. */
  private programFor(theme: Theme): Program | null {
    const gl = this.gl!, needed = parts(theme), key = Object.values(needed).join();
    let found = this.programs.get(key);
    if (!found) {
      const program = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment(needed)]] as const) {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      }
      gl.bindAttribLocation(program, 0, 'corner');
      gl.linkProgram(program);
      this.programs.set(key, (found = { program, uniforms: null, look: null }));
    }
    if (found.uniforms) return found;

    const { program } = found;
    // Asking for the result would stop everything until it is there.
    if (this.inBackground && !gl.getProgramParameter(program, this.inBackground.COMPLETION_STATUS_KHR)) return null;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const wrong = gl.getAttachedShaders(program)!.map((s) => gl.getShaderInfoLog(s)).join('') || gl.getProgramInfoLog(program);
      throw new Error(wrong || 'The shader does not work');
    }
    found.uniforms = new Map();
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const { name, type } = gl.getActiveUniform(program, i)!;
      found.uniforms.set(name, { at: gl.getUniformLocation(program, name)!, type });
    }
    return found;
  }

  private set({ uniforms }: Program, values: Record<string, number | number[]>) {
    const gl = this.gl!;
    for (const [name, value] of Object.entries(values)) {
      const uniform = uniforms!.get(name);
      if (!uniform) continue; // this look does without it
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

  /**
   * Draws the scene on a canvas of this size (CSS pixels). False when its look is still being prepared: the one before
   * is shown for that long, and it is worth trying again soon.
   */
  draw(width: number, height: number, dpr: number, scene: Scene): boolean {
    const gl = this.gl;
    if (!gl) return true;
    const ready = this.programFor(scene.theme);
    if (ready) this.shown = { program: ready, theme: scene.theme };
    if (!this.shown) return false;
    const { program, theme } = this.shown, { body, wallpaper, scale: k, mouse, spot, pulse } = scene;

    const w = Math.max(1, Math.round(width * dpr)), h = Math.max(1, Math.round(height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) Object.assign(this.canvas, { width: w, height: h });
    gl.viewport(0, 0, w, h);

    const useWall = theme.material === 'glass' && wallpaper;
    if (useWall) this.loadWallpaper(wallpaper, theme.blur);
    gl.useProgram(program.program);
    if (theme !== program.look) this.set(program, themeUniforms((program.look = theme)));
    this.set(program, {
      uCanvas: [w / (dpr * k), h / (dpr * k)], uDpr: dpr * k, uTime: scene.time,
      uBody: [body.x + body.width / 2, body.y + body.height / 2, body.width / 2, body.height / 2].map((n) => n / k),
      uMouse: [mouse.x / k, mouse.y / k, mouse.near],
      uSpot: [(spot?.x ?? 0) / k, spot?.near ?? 0],
      uPulse: pulse ? [pulse.x / k, pulse.age] : [0, -1],
      uHasWall: useWall ? 1 : 0,
      uWallAt: useWall ? [scene.origin.x, scene.origin.y, wallpaper.width, wallpaper.height].map((n) => n / k) : [0, 0, 1, 1],
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return !!ready;
  }

  dispose() {
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
    this.gl = null;
  }
}
