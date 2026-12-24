// Where everything on the bar goes. Pure functions: positions in, positions out.
import type { Config } from '../model/config';
import type { Theme } from '../theme/theme';

export interface Rect { x: number; y: number; width: number; height: number }

export interface BarLayout {
  /** Plate size after shrinking to fit. */
  size: number;
  /** From one icon's centre to the next. */
  pitch: number;
  /** The body of the bar while nothing is hovered. */
  bar: Rect;
  /** Centre line of the icons. */
  middle: number;
  count: number;
}

/** The icon size the looks were designed for. All of a look grows and shrinks with the icons, down to its glow. */
export const DESIGN_SIZE = 52;
export const SMALLEST = 20;
export const LARGEST = 96;

/** How large a dock with icons of this size is, compared to how it was designed. */
export const scaleOf = (size: number) => size / DESIGN_SIZE;
/** An empty dock has room for a hint instead of icons, and is never shorter than this. */
const HINT = 236, SHORTEST = 330;

/** v1 drew its skins 113 pixels tall behind 52 pixel icons, and that much wider than the row of icons. */
export const SKIN_HEIGHT = 113 / DESIGN_SIZE;
export const SKIN_EXTRA_WIDTH = 75 / DESIGN_SIZE;

/** Never closer to the sides of the screen than this. */
const MARGIN = 8;

type Look = Pick<Theme, 'padX' | 'padY' | 'skin'>;
type Setup = Pick<Config, 'plateSize' | 'gap' | 'edge' | 'edgeMargin'>;

/** "room.side" is how far the look shines past the ends of a bar of normal size. */
export function layoutBar(count: number, setup: Setup, look: Look, room: { width: number; height: number; side: number }): BarLayout {
  const padding = (size: number) => {
    const k = scaleOf(size);
    return look.skin
      ? { x: (SKIN_EXTRA_WIDTH * size) / 2, y: ((SKIN_HEIGHT - 1) * size) / 2 }
      : { x: look.padX * k, y: look.padY * k };
  };
  const gapOf = (size: number) => setup.gap * scaleOf(size);
  const rowOf = (size: number) => count * size + Math.max(0, count - 1) * gapOf(size);

  // More icons than fit: everything shrinks together, gaps, padding and glow included.
  const wanted = rowOf(setup.plateSize) + 2 * padding(setup.plateSize).x, glow = room.side * scaleOf(setup.plateSize);
  const fits = Math.min(room.width / (wanted + 2 * glow), (room.width - 2 * MARGIN) / wanted);
  const shrink = Math.min(1, Math.max(SMALLEST / setup.plateSize, fits));
  const size = shrink === 1 ? setup.plateSize : Math.floor(setup.plateSize * shrink);

  const pad = padding(size);
  const width = Math.round(count ? rowOf(size) + 2 * pad.x : Math.max(SHORTEST, HINT + 2 * pad.x));
  const height = Math.round(size + 2 * pad.y);
  const x = Math.round((room.width - width) / 2);
  const y = setup.edge === 'top' ? setup.edgeMargin : room.height - setup.edgeMargin - height;
  return { size, pitch: size + gapOf(size), bar: { x, y, width, height }, middle: y + height / 2, count };
}

/** Centre of a slot while nothing is hovered. */
export const slotX = (l: BarLayout, index: number) => l.bar.x + l.bar.width / 2 + (index - (l.count - 1) / 2) * l.pitch;

/** The slot under x, or -1 beyond the first and last icon. */
export function slotAt(l: BarLayout, x: number): number {
  const index = Math.round((x - slotX(l, 0)) / l.pitch) || 0; // never -0
  return index >= 0 && index < l.count && Math.abs(x - slotX(l, index)) <= l.pitch / 2 ? index : -1;
}

// ---- the wave -------------------------------------------------------------------------------------------------------

/** How many icons to each side the wave reaches. */
const WAVE_REACH = 2.6;

/**
 * Magnification like a lens under the mouse. Instead of scaling icons and then pushing them apart, the whole row is
 * stretched by one smooth curve. So icons never overlap, and the one under the mouse stays under the mouse.
 */
export function wave(l: BarLayout, mouse: number, extra: number) {
  const reach = WAVE_REACH * l.pitch;
  return {
    scale: (x: number) => {
      const d = Math.abs(x - mouse);
      return d >= reach ? 1 : 1 + extra * Math.cos((Math.PI * d) / (2 * reach)) ** 2;
    },
    move: (x: number) => {
      const d = x - mouse;
      const pushed = Math.abs(d) >= reach
        ? Math.sign(d) * (reach / 2)
        : d / 2 + (reach / (2 * Math.PI)) * Math.sin((Math.PI * d) / reach);
      return x + extra * pushed;
    },
  };
}

/** The most a wave can add to each end of the bar. */
export const waveGrowth = (l: BarLayout, extra: number) => Math.ceil((extra * WAVE_REACH * l.pitch) / 2);

// ---- springs --------------------------------------------------------------------------------------------------------

export interface Spring { at: number; speed: number }

export const spring = (at: number): Spring => ({ at, speed: 0 });

/**
 * Moves a spring towards its goal. Solved exactly rather than stepwise, so it behaves the same at 30 and at 240
 * frames a second and can never blow up. "bounce" 0 arrives without overshooting. Returns true while still moving.
 */
export function pull(s: Spring, goal: number, seconds: number, stiffness = 24, bounce = 0, close = 0.05): boolean {
  const damping = 1 - bounce, x = s.at - goal, v = s.speed;
  if (Math.abs(x) < close && Math.abs(v) < close * stiffness) {
    s.at = goal;
    s.speed = 0;
    return false;
  }
  if (damping >= 1) {
    const e = Math.exp(-stiffness * seconds), c = v + stiffness * x;
    s.at = goal + (x + c * seconds) * e;
    s.speed = (v - stiffness * c * seconds) * e;
  } else {
    const w = stiffness * Math.sqrt(1 - damping * damping), e = Math.exp(-damping * stiffness * seconds);
    const c = (v + damping * stiffness * x) / w, cos = Math.cos(w * seconds), sin = Math.sin(w * seconds);
    s.at = goal + e * (x * cos + c * sin);
    s.speed = e * (v * cos - (w * x + damping * stiffness * c) * sin);
  }
  return true;
}

// ---- dragging -------------------------------------------------------------------------------------------------------

/** What the mouse is over while something is dragged along the bar. */
export type BarTarget =
  | { kind: 'gap'; index: number } // drop between icons
  | { kind: 'onto'; index: number } // the middle of an icon: may become a folder
  | { kind: 'away' };

const LEEWAY = { x: 46, y: 60 };

/**
 * "layout" is the bar without the dragged icon but with room for it, so it has one slot more than there are other
 * icons; "gap" says which slot that is right now. The gap only moves when the mouse passes an icon's outer quarter.
 * That leaves the middle of each icon reachable for making folders, instead of icons fleeing from the mouse. Folders
 * cannot go into anything, so with "merge" off only the gaps count.
 */
export function targetOnBar(l: BarLayout, gap: number | null, mouse: { x: number; y: number }, merge = true): BarTarget {
  const { bar } = l;
  if (mouse.x < bar.x - LEEWAY.x || mouse.x > bar.x + bar.width + LEEWAY.x
    || mouse.y < bar.y - LEEWAY.y || mouse.y > bar.y + bar.height + LEEWAY.y) return { kind: 'away' };

  const others = gap === null ? l.count : l.count - 1;
  const slot = Math.round((mouse.x - slotX(l, 0)) / l.pitch);
  if (slot < 0) return { kind: 'gap', index: 0 };
  if (slot >= l.count) return { kind: 'gap', index: others };
  if (slot === gap) return { kind: 'gap', index: gap };

  const index = gap !== null && slot > gap ? slot - 1 : slot; // which of the other icons this is
  const off = (mouse.x - slotX(l, slot)) / l.pitch;
  if (merge && Math.abs(off) <= 0.26) return { kind: 'onto', index };
  return { kind: 'gap', index: off < 0 ? index : index + 1 };
}
