import { isAnimated, type Theme } from '../theme/theme';
import { SurfaceRenderer, type Body, type Wallpaper } from './renderer';

const FRAME = 1000 / 30; // plenty for slow light, at half the cost of a smooth 60

/**
 * Keeps one canvas up to date while doing as little as possible: a still look is drawn once and then costs nothing,
 * a moving one runs at 30 frames a second, and nothing at all happens while the dock is covered.
 */
export class SurfaceView {
  private readonly renderer: SurfaceRenderer;
  private theme: Theme | null = null;
  private body: Body = { x: 0, y: 0, width: 0, height: 0 };
  private size = { width: 0, height: 0 };
  private origin = { x: 0, y: 0 };
  private wallpaper: Wallpaper | null = null;
  private mouse = { x: 0, y: 0, near: 0, over: false };
  private paused = false;
  private moving = true;
  private frame = 0;
  private timer = 0;
  private last = 0;
  private time = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new SurfaceRenderer(canvas, () => this.redraw());
  }

  /** False on a PC that cannot do WebGL; a plain box is shown instead. */
  get works() { return this.renderer.works; }

  setTheme(theme: Theme, moving: boolean) {
    this.theme = theme;
    this.moving = moving && isAnimated(theme);
    this.redraw();
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    if (!paused) this.redraw();
  }

  setWallpaper(wallpaper: Wallpaper | null) {
    this.wallpaper = wallpaper;
    if (this.theme?.material === 'glass') this.redraw();
  }

  /** Canvas size, the body on it, and where the canvas lies in the window. */
  place(width: number, height: number, body: Body, origin: { x: number; y: number }) {
    this.size = { width, height };
    this.body = body;
    this.origin = origin;
    this.redraw();
  }

  /** Mouse position relative to the centre of the body, or null when it has left. */
  point(at: { x: number; y: number } | null) {
    if (!at && !this.mouse.over) return;
    this.mouse.over = !!at;
    if (at) Object.assign(this.mouse, at);
    if (this.theme && (this.theme.sheen > 0 || this.theme.energy > 0)) this.redraw();
  }

  redraw() {
    if (this.frame) return;
    clearTimeout(this.timer);
    this.timer = 0;
    this.frame = requestAnimationFrame(this.draw);
  }

  private readonly draw = (now: number) => {
    this.frame = 0;
    if (!this.theme || !this.size.width) return;
    const seconds = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.moving) this.time += seconds;

    // The highlight fades in and out rather than snapping to the mouse.
    const target = this.mouse.over ? 1 : 0;
    this.mouse.near += (target - this.mouse.near) * (1 - Math.exp(-seconds * 9));
    if (Math.abs(target - this.mouse.near) < 0.01) this.mouse.near = target;

    this.renderer.draw(this.size.width, this.size.height, devicePixelRatio, {
      theme: this.theme, body: this.body, time: this.time, mouse: this.mouse, wallpaper: this.wallpaper, origin: this.origin,
    });

    if (this.paused) return;
    if (this.mouse.near !== target) this.redraw();
    else if (this.moving) this.timer = window.setTimeout(() => { this.timer = 0; this.redraw(); }, FRAME - 6);
  };

  dispose() {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.timer);
    this.frame = -1; // nothing may start it again
    this.renderer.dispose();
  }
}
