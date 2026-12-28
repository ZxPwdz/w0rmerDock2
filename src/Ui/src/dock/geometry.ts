// Works out from the settings and what is being dragged where everything belongs. The page draws from it and the drag
// code aims with it, so the two can never disagree.
import { layoutPanel, type PanelLayout } from '../folders/panelLayout';
import { opensPanel, type Config, type Edge, type Item } from '../model/config';
import { crest, pulseRise, reach, type Theme } from '../theme/theme';
import { BEHIND } from './guests';
import { DESIGN_SIZE, layoutBar, shareOf, slotX, type BarLayout, type Rect } from './layout';
import type { Ui } from './ui';

export interface Room { width: number; height: number }
export interface Point { x: number; y: number }

export interface Geometry {
  bar: BarLayout;
  /** What stands in each place on the bar. Null is a gap held open for something being dragged. */
  slots: (Item | null)[];
  folder: Item | null;
  panel: PanelLayout | null;
  /** The same for the open folder. */
  cells: (Item | null)[];
}

/** How far the logo or the pulse bars of a look stick out of a bar of normal size, towards the edge of the screen. */
export function sticksOut(theme: Theme, edge: Edge): number {
  const logo = crest(theme), bars = edge === 'top' ? pulseRise(theme) : 0;
  if (!logo) return bars;
  return Math.max(bars, edge === 'top' ? -logo.y : logo.y + logo.height - (DESIGN_SIZE + 2 * theme.padY));
}

const withGap = (list: Item[], drag: Ui['drag'], gap: number | null): (Item | null)[] => {
  const rest = drag?.item ? list.filter((i) => i.id !== drag.item!.id) : list;
  return gap === null ? rest : [...rest.slice(0, gap), null, ...rest.slice(gap)];
};

/** "guests" are the programs that stand behind the user's own icons while they are open, see guests.ts. */
export function measure(config: Config, theme: Theme, view: Pick<Ui, 'folder' | 'drag'> & Partial<Pick<Ui, 'live'>>, room: Room, guests: Item[] = []): Geometry {
  const { drag } = view, over = drag?.over;
  const own = withGap(config.items, drag, over?.kind === 'bar' || over?.kind === 'onto' ? over.gap : null);
  const apart = guests.length > 0 && own.length > 0 && (own.at(-1) ?? drag?.item)?.kind !== 'divider';
  const slots = [...own, ...(apart ? [BEHIND] : []), ...guests];
  const bar = layoutBar(slots.map((s) => shareOf(s ?? drag?.item, theme)), config, theme, { ...room, side: reach(theme).side, sticksOut: sticksOut(theme, config.edge) }, own.length);
  const folder = config.items.find((i) => opensPanel(i) && i.id === view.folder) ?? null;
  if (!folder) return { bar, slots, folder, panel: null, cells: [] };

  const inside = (folder.live ? view.live?.id === folder.id && view.live.files : folder.items) || [], cells = withGap(inside, drag, over?.kind === 'panel' ? over.gap : null);
  // Room for what is being dragged from the start. If the panel grew only once it is reached, its rows would move away
  // under the mouse.
  const coming = drag && !folder.live && goesIntoFolders(drag.item) && !inside.some((i) => i.id === drag.item?.id) ? 1 : 0;
  const panel = layoutPanel(inside.length, inside.length + coming, {
    bar: bar.bar, anchor: slotX(bar, slots.indexOf(folder)), size: config.plateSize, edge: config.edge, room,
  });
  return { bar, slots, folder, panel, cells };
}

/** Folders take apps, and files from other programs (null while they are dragged in). */
export const goesIntoFolders = (item: Item | null) => !item || item.kind === 'app';

export const contains = (r: Rect, p: Point) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

export const expand = (r: Rect, by: number | { side: number; top: number; bottom: number }): Rect => {
  const { side, top, bottom } = typeof by === 'number' ? { side: by, top: by, bottom: by } : by;
  return { x: r.x - side, y: r.y - top, width: r.width + 2 * side, height: r.height + top + bottom };
};

export function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}

const EDGE_OF_WINDOW = 8;

/** Puts a menu next to what it belongs to: above it for a dock at the bottom, below it for one at the top. */
export function placeNear(anchor: Rect, size: { width: number; height: number }, edge: Edge, room: Room, gap = 10): Point {
  const within = (at: number, length: number, space: number) =>
    Math.round(Math.max(EDGE_OF_WINDOW, Math.min(at, space - length - EDGE_OF_WINDOW)));
  const above = anchor.y - gap - size.height, below = anchor.y + anchor.height + gap;
  const fitsAbove = above >= EDGE_OF_WINDOW, fitsBelow = below + size.height <= room.height - EDGE_OF_WINDOW;
  const y = (edge === 'bottom' ? fitsAbove || !fitsBelow : fitsAbove && !fitsBelow) ? above : below;
  return {
    x: within(anchor.x + anchor.width / 2 - size.width / 2, size.width, room.width),
    y: within(y, size.height, room.height),
  };
}
