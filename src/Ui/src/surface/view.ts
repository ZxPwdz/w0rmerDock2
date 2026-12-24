import { pull, spring, type Rect } from '../dock/layout';
import { isAnimated, reach, type Theme } from '../theme/theme';
import { SurfaceRenderer, type Wallpaper } from './renderer';

/**
 * Slow light looks as good at 20 frames a second as at 60, for a third of the cost. Light that travels needs more, and
 * light that has been slowed down gets by with less.
 */
const frameTime = (t: Theme) => 1000 / Math.max(12, (t.runner > 0 || t.scan > 0 || t.electric > 0 || t.rain > 0 ? 30 : 20) * t.speed);

/** The canvas of a body that moves is this much wider on both sides, or it would have to be resized at every step. */
const SLACK = 64;

/** Seconds a wave of light needs to run out. */
const PULSE = 2.2;

/**
 * Keeps one canvas up to date while doing as little as possible: a still look is drawn once and then costs nothing,
 * a moving one is drawn only as often as it needs, and nothing at all happens while the dock is covered.
 */
export class SurfaceView {
  private readonly renderer: SurfaceRenderer;
  private readonly slack: number;
  private theme: Theme | null = null;
  private body: Rect | null = null;
  private scale = 1;
  private wallAt = { x: 0, y: 0 };
  private box: Rect | null = null;
  private wallpaper: Wallpaper | null = null;
  private mouse = { x: 0, y: 0, near: 0, over: false };
  private spot = { ...spring(0), near: 0, goal: null as number | null };
  private pulse: { x: number; age: number } | null = null;
  private paused = false;
  private moving = true;
  private frame = 0;
  private timer = 0;
  private last = 0;
  private time = 0;

  constructor(private readonly canvas: HTMLCanvasElement, moves = false) {
    this.slack = moves ? SLACK : 0;
    this.renderer = new SurfaceRenderer(canvas, () => this.redraw());
    addEventListener('resize', this.redraw); // also comes when Windows is set to another scale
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

  /** Where the body is, how large the dock is, and which spot of the wallpaper lies at 0, 0. The canvas goes wherever that takes it. */
  place(body: Rect, scale: number, wallAt: { x: number; y: number }) {
    this.body = body;
    this.scale = scale;
    this.wallAt = wallAt;
    this.redraw();
  }

  /** Mouse position relative to the centre of the body, or null when it has left. */
  point(at: { x: number; y: number } | null) {
    if (!at && !this.mouse.over) return;
    this.mouse.over = !!at;
    if (at) Object.assign(this.mouse, at);
    if (this.theme && (this.theme.sheen > 0 || this.theme.energy > 0)) this.redraw();
  }

  /** The icon the lamp goes to, relative to the centre of the body. Null sends it back to the middle. */
  guide(x: number | null) {
    if (this.spot.goal === x) return;
    this.spot.goal = x;
    if (this.theme && this.theme.guide > 0) this.redraw();
  }

  /** Light runs along the bar from here to both ends. */
  send(x: number) {
    if (!this.theme?.pulse) return;
    this.pulse = { x, age: 0 };
    this.redraw();
  }

  readonly redraw = () => {
    if (this.frame) return;
    clearTimeout(this.timer);
    this.timer = 0;
    this.frame = requestAnimationFrame(this.draw);
  };

  /** The canvas lies only where the look reaches, because all of it is put on the screen again with every frame. */
  private fit(theme: Theme, body: Rect): Rect {
    const r = reach(theme, this.scale), old = this.box;
    const from = Math.floor(body.x - r.side), to = Math.ceil(body.x + body.width + r.side) + 1;
    const y = Math.floor(body.y - r.top), height = Math.ceil(body.height + r.top + r.bottom) + 1;
    if (old && old.y === y && old.height === height && old.x <= from && old.x + old.width >= to
      && old.width - (to - from) <= 4 * this.slack) return old;

    const box = (this.box = { x: from - this.slack, y, width: to - from + 2 * this.slack, height });
    Object.assign(this.canvas.style, { left: `${box.x}px`, top: `${y}px`, width: `${box.width}px`, height: `${height}px` });
    return box;
  }

  private readonly draw = (now: number) => {
    this.frame = 0;
    const { theme, body, mouse, wallAt, spot } = this;
    if (!theme || !body) return;
    const seconds = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.moving) this.time += seconds * theme.speed;

    // Lights fade in and out rather than snapping to the mouse.
    let busy = false;
    const fade = (from: number, to: number) => {
      const next = from + (to - from) * (1 - Math.exp(-seconds * 9));
      if (Math.abs(to - next) < 0.01) return to;
      busy = true;
      return next;
    };
    mouse.near = fade(mouse.near, mouse.over ? 1 : 0);
    if (theme.guide > 0) {
      spot.near = fade(spot.near, spot.goal === null ? 0 : 1);
      busy = pull(spot, spot.goal ?? 0, seconds, 17, 0.1, 0.2) || busy;
    }
    if (this.pulse && (this.pulse.age += seconds) > PULSE) this.pulse = null;
    busy ||= this.pulse !== null;

    const box = this.fit(theme, body);
    const ready = this.renderer.draw(box.width, box.height, devicePixelRatio, {
      theme, scale: this.scale, time: this.time, mouse, spot: { x: spot.at, near: spot.near }, pulse: this.pulse, wallpaper: this.wallpaper,
      body: { ...body, x: body.x - box.x, y: body.y - box.y }, origin: { x: box.x + wallAt.x, y: box.y + wallAt.y },
    });
    this.canvas.toggleAttribute('data-waiting', !ready);

    const again = (wait: number) => { this.timer = window.setTimeout(() => { this.timer = 0; this.redraw(); }, wait); };
    if (!ready) again(30);
    else if (this.paused) return;
    else if (busy) this.redraw();
    else if (this.moving) again(frameTime(theme) - 6);
  };

  dispose() {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.timer);
    removeEventListener('resize', this.redraw);
    this.frame = -1; // nothing may start it again
    this.renderer.dispose();
  }
}
