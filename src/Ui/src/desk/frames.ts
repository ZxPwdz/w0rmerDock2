// Paints still frames in the dock's look. A browser only allows a handful of live graphics canvases, so one that nobody sees
// paints them all, and each gets a copy. After that it is put away: a desktop that stands still costs nothing.
import { getState } from '../model/store';
import type { Rect } from '../dock/layout';
import { SurfaceRenderer } from '../surface/renderer';
import { reach, type Theme } from '../theme/theme';
import { luma } from './look';

export interface Picture {
  look: Theme;
  /** How large the details of the look are: 1 is as they were made. */
  scale: number;
  /** The body without its glow, in the page: glass shows the wallpaper that is behind it there. The canvas lies in a box of this size. */
  rect: Rect;
}

/** "brightness" is how bright the body came out, to choose the ink by: 0 is black, 1 is white. */
type Done = (painted: boolean, brightness: number) => void;

/** A look has to be prepared by the graphics card the first time, and is asked for again until it is. */
const AGAIN = 30;
/** How long the painter waits for more to do. */
const STAYS = 5000;
/** The graphics card may restart in the middle of it. */
const ATTEMPTS = 3;
/** Living looks are caught at a moment that suits them. */
const MOMENT = 2.4;

const waiting = new Map<HTMLCanvasElement, { picture: Picture; done: Done }>();
let painter: { canvas: OffscreenCanvas; renderer: SurfaceRenderer } | null = null;
let frame = 0, timer = 0, failures = 0;
const probe = new OffscreenCanvas(12, 12).getContext('2d', { willReadFrequently: true })!;

/** Paints a frame as soon as it can be done, or says that this PC can't. A later picture for the same canvas takes its place. */
export function paint(canvas: HTMLCanvasElement, picture: Picture, done: Done) {
  waiting.set(canvas, { picture, done });
  frame ||= requestAnimationFrame(work);
}

export const forget = (canvas: HTMLCanvasElement) => void waiting.delete(canvas);

function later(run: () => void, after: number) {
  clearTimeout(timer);
  timer = window.setTimeout(run, after);
}

function putAway() {
  painter?.renderer.dispose();
  painter = null;
}

function work() {
  frame = 0;
  try {
    if (!painter) {
      const canvas = new OffscreenCanvas(1, 1);
      painter = { canvas, renderer: new SurfaceRenderer(canvas) };
    }
    if (!painter.renderer.works) throw new Error('There is nothing to draw with');
    for (const [canvas, { picture, done }] of waiting) {
      if (!draw(canvas, picture)) continue;
      waiting.delete(canvas);
      done(true, brightnessOf(canvas, picture));
    }
    failures = 0;
  } catch {
    putAway();
    if (++failures >= ATTEMPTS) {
      for (const { done } of waiting.values()) done(false, 0);
      waiting.clear();
      failures = 0;
    }
  }
  if (waiting.size) later(() => { frame ||= requestAnimationFrame(work); }, failures ? 500 : AGAIN);
  else later(putAway, STAYS);
}

/** False while the graphics card is still preparing this look. */
function draw(target: HTMLCanvasElement, { look, scale, rect }: Picture): boolean {
  const { canvas, renderer } = painter!, around = reach(look, scale);
  const width = rect.width + 2 * around.side, height = rect.height + around.top + around.bottom;
  if (!renderer.draw(width, height, devicePixelRatio, {
    theme: look, scale, time: MOMENT, mouse: { x: 0, y: 0, near: 0 }, wallpaper: getState().wallpaper,
    body: { x: around.side, y: around.top, width: rect.width, height: rect.height }, origin: { x: rect.x - around.side, y: rect.y - around.top },
  })) return false;
  if (!renderer.works) throw new Error('The graphics card has gone');
  // Its box changes together with the picture in it, or the old one would be stretched while a new look is being prepared.
  Object.assign(target.style, { left: `${-around.side}px`, top: `${-around.top}px`, width: `${width}px`, height: `${height}px` });
  Object.assign(target, { width: canvas.width, height: canvas.height });
  // Kept in ordinary memory, where it also survives when the graphics card starts again.
  target.getContext('2d', { willReadFrequently: true })!.drawImage(canvas, 0, 0);
  return true;
}

/** Of the part in the middle, where something is written, and not of the bright lines around it. */
function brightnessOf(canvas: HTMLCanvasElement, { look, scale, rect }: Picture): number {
  const { side, top } = reach(look, scale), { width, height } = probe.canvas, sharp = devicePixelRatio, rim = rect.height / 5;
  probe.drawImage(canvas, (side + rim) * sharp, (top + rim) * sharp, (rect.width - 2 * rim) * sharp, (rect.height - 2 * rim) * sharp, 0, 0, width, height);
  const { data } = probe.getImageData(0, 0, width, height);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += luma(data[i], data[i + 1], data[i + 2]);
  return sum / (width * height * 255);
}
