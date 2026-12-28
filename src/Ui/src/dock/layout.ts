// Where everything on the bar goes. Pure functions: positions in, positions out.
import type { Config, Item } from '../model/config';
import type { GaugeStyle, Theme } from '../theme/theme';

export interface Rect { x: number; y: number; width: number; height: number }

export interface BarLayout {
  /** Plate size after shrinking to fit. */
  size: number;
  /** From one icon's centre to the next. */
  pitch: number;
  /** The body of the bar while nothing is hovered. */
  bar: Rect;
  /** How much of its left end belongs to a logo, so that nothing else goes there. */
  lead: number;
  /** Centre line of the icons. */
  middle: number;
  count: number;
  /** Where everything stands: the middle of each thing, and its width without the space beside it. */
  places: { x: number; width: number }[];
  /** The first so many are the user's own. What stands behind them comes and goes by itself. */
  own: number;
}

/** The icon size the looks were designed for. All of a look grows and shrinks with the icons, down to its glow. */
export const DESIGN_SIZE = 52;
export const SMALLEST = 20;
export const LARGEST = 96;

/** How large a dock with icons of this size is, compared to how it was designed. */
export const scaleOf = (size: number) => size / DESIGN_SIZE;
/** An empty dock has room for a hint instead of icons, and is never shorter than this. */
const HINT = 236, SHORTEST = 330;
/** A divider only takes this share of the width of an icon. */
const DIVIDER = 0.25;
/** An instrument takes more room than an icon, depending on what it is set in. */
const GAUGES: Record<GaugeStyle, number> = { plate: 1, ring: 1.24, halo: 1.56, housing: 1.62 };
/** What the gauge of a widget looks like, and "plate" for everything that is none. */
export const gaugeStyle = (look: Pick<Theme, 'gauge' | 'skin'>, item: Item | null | undefined): GaugeStyle =>
  (!look.skin && item?.widget && item.widget !== 'clock' && item.widget !== 'notes' ? look.gauge : 'plate');
export const shareOf = (item: Item | null | undefined, look: Pick<Theme, 'gauge' | 'skin'>) => (item?.kind === 'divider' ? DIVIDER : GAUGES[gaugeStyle(look, item)]);
/** In whole pixels, or a thin line would be soft. */
export const widthOf = (share: number, size: number) => Math.round(share * size);

/** v1 drew its skins 113 pixels tall behind 52 pixel icons, and that much wider than the row of icons. */
export const SKIN_HEIGHT = 113 / DESIGN_SIZE;
export const SKIN_EXTRA_WIDTH = 75 / DESIGN_SIZE;

/** Never closer to the sides of the screen than this. */
const MARGIN = 8;

type Look = Pick<Theme, 'padX' | 'padY' | 'skin' | 'logoRoom'>;
type Setup = Pick<Config, 'plateSize' | 'gap' | 'edge' | 'edgeMargin'>;

interface BarRoom {
  width: number;
  height: number;
  /** How far the look shines past the ends of a bar of normal size. */
  side: number;
  /** How far its logo or its pulse bars stick out of the bar towards the edge of the screen, which must not cut them off. */
  sticksOut?: number;
}

/** "shares" says how wide each thing on the bar is, compared to an icon. */
export function layoutBar(shares: number[], setup: Setup, look: Look, room: BarRoom, own = shares.length): BarLayout {
  const count = shares.length;
  const padding = (size: number) => {
    const k = scaleOf(size);
    return look.skin
      ? { x: (SKIN_EXTRA_WIDTH * size) / 2, y: ((SKIN_HEIGHT - 1) * size) / 2, lead: 0 }
      : { x: look.padX * k, y: look.padY * k, lead: look.logoRoom * k };
  };
  const gapOf = (size: number) => setup.gap * scaleOf(size);
  const widthsAt = (size: number) => shares.map((share) => widthOf(share, size));
  const together = (widths: number[]) => widths.reduce((sum, width) => sum + width, 0);
  const rowOf = (size: number) => together(widthsAt(size)) + Math.max(0, count - 1) * gapOf(size);

  // More icons than fit: everything shrinks together, gaps, padding and glow included.
  const usual = padding(setup.plateSize), wanted = rowOf(setup.plateSize) + 2 * usual.x + usual.lead, glow = room.side * scaleOf(setup.plateSize);
  const fits = Math.min(room.width / (wanted + 2 * glow), (room.width - 2 * MARGIN) / wanted);
  const shrink = Math.min(1, Math.max(SMALLEST / setup.plateSize, fits));
  const size = shrink === 1 ? setup.plateSize : Math.floor(setup.plateSize * shrink);

  const pad = padding(size), lead = Math.round(pad.lead);
  const width = Math.round(count ? rowOf(size) + 2 * pad.x : Math.max(SHORTEST, HINT + 2 * pad.x)) + lead;
  const height = Math.round(size + 2 * pad.y);
  const x = Math.round((room.width - width) / 2);
  const margin = Math.max(setup.edgeMargin, Math.ceil((room.sticksOut ?? 0) * scaleOf(size)));
  const y = setup.edge === 'top' ? margin : room.height - margin - height;

  // As if all were icons, and then closer to the middle by the room that the narrow ones leave.
  const pitch = size + gapOf(size), widths = widthsAt(size), centre = x + (width + lead) / 2;
  let closer = (count * size - together(widths)) / 2;
  const places = widths.map((wide, i) => {
    const spare = (size - wide) / 2, at = centre + (i - (count - 1) / 2) * pitch + closer - spare;
    closer -= 2 * spare;
    return { x: at, width: wide };
  });
  return { size, pitch, bar: { x, y, width, height }, lead, middle: y + height / 2, count, places, own };
}

/** Centre of a place while nothing is hovered, or the left end of the bar for something that has none. */
export const slotX = (l: BarLayout, index: number) => l.places[index]?.x ?? l.bar.x;

/** Half of what belongs to a place: itself, and the space halfway to its neighbours. */
const halfOf = (l: BarLayout, { width }: BarLayout['places'][number]) => (width + l.pitch - l.size) / 2;

/** The place under x, or -1 beyond the first and the last. */
export function slotAt(l: BarLayout, x: number): number {
  if (!l.count || x < l.places[0].x - halfOf(l, l.places[0])) return -1;
  return l.places.findIndex((place) => x <= place.x + halfOf(l, place));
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
 * cannot go into anything, so with "merge" off only the gaps count. Behind the user's own icons there are none: over
 * what stands there it is the end of their own.
 */
export function targetOnBar(l: BarLayout, gap: number | null, mouse: { x: number; y: number }, merge = true): BarTarget {
  const { bar } = l;
  if (mouse.x < bar.x - LEEWAY.x || mouse.x > bar.x + bar.width + LEEWAY.x
    || mouse.y < bar.y - LEEWAY.y || mouse.y > bar.y + bar.height + LEEWAY.y) return { kind: 'away' };

  const others = gap === null ? l.own : l.own - 1, slot = slotAt(l, mouse.x);
  if (slot < 0) return { kind: 'gap', index: mouse.x < bar.x + (bar.width + l.lead) / 2 ? 0 : others };
  if (slot >= l.own) return { kind: 'gap', index: others };
  if (slot === gap) return { kind: 'gap', index: gap };

  const index = gap !== null && slot > gap ? slot - 1 : slot; // which of the other icons this is
  const off = (mouse.x - slotX(l, slot)) / (2 * halfOf(l, l.places[slot]));
  if (merge && Math.abs(off) <= 0.26) return { kind: 'onto', index };
  return { kind: 'gap', index: off < 0 ? index : index + 1 };
}
