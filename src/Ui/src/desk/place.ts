// Where the panels on the desktop go. Pure functions: positions in, positions out. The desktop's page draws with them, and
// the dock finds a spot for a new panel with them.
import type { Point, Room } from '../dock/geometry';
import type { Rect } from '../dock/layout';
import type { DeskPanel, PanelKind } from '../model/config';

/** All kinds are equally wide, so that they make a tidy column however they are mixed. */
export const WIDTH = 276;
/** Between two panels, and between a panel and the edge of the screen. */
export const GAP = 12, MARGIN = 20;
/** Around what a panel shows. */
export const PAD = { x: 18, y: 16 };
export const HEAD = 28;

export const SMALLEST = 0.6, LARGEST = 2, STEP = 0.05;

/** What decides how tall a panel is, apart from its kind. */
export interface Contents {
  drives: number;
  graphics: boolean;
  /** How much room the text of each note takes, by the id of its panel. */
  notes: Record<string, number>;
}

/** What the dock takes for granted, which does not know what the panels show. */
export const usual: Contents = { drives: 2, graphics: true, notes: {} };

export const ROW = { graph: 52, drive: 32, gap: 12 };
export const WEEK = 30, WEEKDAYS = 24;
/** A note that needs more than this can be scrolled. */
export const NOTE_MOST = 380;
const NOTE = { least: 44, usual: 240 };

const rows = (count: number, height: number) => HEAD + count * height + Math.max(0, count - 1) * ROW.gap;

function contentHeight(kind: PanelKind, id: string, { drives, graphics, notes }: Contents): number {
  switch (kind) {
    case 'clock': return 114;
    case 'system': return rows(graphics ? 3 : 2, ROW.graph);
    case 'network': return rows(2, ROW.graph);
    case 'drives': return rows(Math.max(1, drives), ROW.drive);
    case 'calendar': return HEAD + WEEKDAYS + 6 * WEEK;
    case 'note': return HEAD + Math.max(NOTE.least, Math.min(notes[id] ?? NOTE.usual, NOTE_MOST));
  }
}

/** How large a panel is on the screen. Whole pixels, so that nothing in it is blurred. */
export function sizeOf({ kind, id, size }: Pick<DeskPanel, 'kind' | 'id' | 'size'>, contents: Contents) {
  return { width: Math.round(WIDTH * size), height: Math.round((contentHeight(kind, id, contents) + 2 * PAD.y) * size) };
}

export const rectOf = (panel: DeskPanel, contents: Contents): Rect => ({ x: panel.x, y: panel.y, ...sizeOf(panel, contents) });

const between = (n: number, least: number, most: number) => Math.max(least, Math.min(n, most));

/** The same panel, but all of it on the screen. */
export const inside = <R extends Rect>(r: R, room: Room): R =>
  ({ ...r, x: Math.round(between(r.x, 0, Math.max(0, room.width - r.width))), y: Math.round(between(r.y, 0, Math.max(0, room.height - r.height))) });

// ---- snapping -------------------------------------------------------------------------------------------------------

/** How close a panel has to come to a line to be drawn to it. */
const PULL = 9;

/** The lines a panel has been drawn to: x is an upright one. */
export interface Lines { x?: number; y?: number }

interface Line { /** Where the panel then starts. */ start: number; /** Where the line is seen. */ at: number }

/** One axis: "a" is where something starts, "n" how long it is. */
function linesAlong(n: number, screen: number, others: { a: number; n: number; beside: boolean }[]): Line[] {
  return [
    { start: MARGIN, at: MARGIN }, { start: screen - MARGIN - n, at: screen - MARGIN },
    { start: (screen - n) / 2, at: screen / 2 },
    { start: 0, at: 0 }, { start: screen - n, at: screen - 1 },
    ...others.flatMap((o) => [
      { start: o.a, at: o.a }, { start: o.a + o.n - n, at: o.a + o.n },
      ...(o.beside ? [{ start: o.a + o.n + GAP, at: o.a + o.n + GAP }, { start: o.a - GAP - n, at: o.a - GAP }] : []),
    ]),
  ];
}

const nearest = (from: number, lines: Line[]): Line | null => {
  const best = lines.reduce((a, b) => (Math.abs(b.start - from) < Math.abs(a.start - from) ? b : a));
  return Math.abs(best.start - from) <= PULL ? best : null;
};

const overlap = (a: number, n: number, b: number, m: number, by = 0) => a < b + m + by && b < a + n + by;

/** Draws a panel to the edges and the middle of the screen, and in line with or right next to the others. */
export function snap(r: Rect, others: Rect[], room: Room): Point & { lines: Lines } {
  const x = nearest(r.x, linesAlong(r.width, room.width, others.map((o) => ({ a: o.x, n: o.width, beside: overlap(r.y, r.height, o.y, o.height, 4 * GAP) }))));
  const y = nearest(r.y, linesAlong(r.height, room.height, others.map((o) => ({ a: o.y, n: o.height, beside: overlap(r.x, r.width, o.x, o.width, 4 * GAP) }))));
  return { x: Math.round(x?.start ?? r.x), y: Math.round(y?.start ?? r.y), lines: { x: x?.at, y: y?.at } };
}

// ---- size -----------------------------------------------------------------------------------------------------------

/** A panel in another size. The side that is closer to the edge of the screen stays where it is. */
export function resized(panel: DeskPanel, to: number, contents: Contents, room: Room): DeskPanel {
  const size = Math.round(between(to, SMALLEST, LARGEST) * 100) / 100;
  const before = inside(rectOf(panel, contents), room), after = sizeOf({ ...panel, size }, contents);
  const x = before.x + before.width / 2 > room.width / 2 ? before.x + before.width - after.width : before.x;
  const y = before.y + before.height / 2 > room.height / 2 ? before.y + before.height - after.height : before.y;
  const { x: left, y: top } = inside({ x, y, ...after }, room);
  return { ...panel, size, x: left, y: top };
}

// ---- a spot for a new one ---------------------------------------------------------------------------------------------

/** Down the right side of the screen, away from the icons on the desktop, then in the next column to the left. */
export function freeSpot(size: { width: number; height: number }, taken: Rect[], room: Room): Point {
  const right = room.width - MARGIN - size.width;
  const columns = [right, ...taken.map((t) => t.x - GAP - size.width)].filter((x) => x >= MARGIN && x <= right).sort((a, b) => b - a);
  const tops = [MARGIN, ...taken.map((t) => t.y + t.height + GAP)].filter((y) => y >= MARGIN && y + size.height <= room.height - MARGIN).sort((a, b) => a - b);
  for (const x of columns) {
    for (const y of tops) {
      if (!taken.some((t) => overlap(x, size.width, t.x, t.width, GAP - 1) && overlap(y, size.height, t.y, t.height, GAP - 1))) return { x, y };
    }
  }
  // No room left: over the others, each one a little further in.
  const step = 28 * (taken.length % 9);
  return inside({ x: right - step, y: MARGIN + step, ...size }, room);
}
