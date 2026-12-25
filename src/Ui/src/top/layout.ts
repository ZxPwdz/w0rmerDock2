// Where everything is on the bar at the top of the screen.
import type { Rect } from '../dock/layout';

/** The bar itself, and how far it stays away from the edges of the screen. The same is left free below it, for its light. */
export const HEIGHT = 30, GAP = 3, SIDE = 6;
/** Free room at both ends: for the look's frame, and for a click that means the bar and none of the windows. */
const START = 7, END = 22;
const BETWEEN = 2;
/** What a button is made of besides its title: the icon with its room on the left, and the room before and after the title. */
const ICON = 26, BEFORE = 7, AFTER = 10;
/** How wide a button gets, and how narrow: then only its icon is left. That is so already when a title would be no more than a letter or two. */
export const MOST = 220, LEAST = 26, WITH_TITLE = 60;
/** As wide as needed, with nothing on it. */
const EMPTY = 150;

/** How wide the button of a window would like to be, going by the width of its title. */
export const wishFor = (title: number) => Math.min(MOST, Math.ceil(ICON + BEFORE + title + AFTER));

/**
 * The same for all of them, by their ids. A button never wants less than it has had before: titles change all the time, and the
 * others should not jump about because of that.
 */
export const wishes = (windows: { id: number; title: string }[], before: Map<number, number>, measure: (title: string) => number) =>
  new Map(windows.map(({ id, title }) => [id, Math.max(before.get(id) ?? 0, wishFor(measure(title)))]));

/** Makes everything fit by taking from the widest first: what is narrow anyway keeps its width for as long as possible. */
export function fit(widths: number[], room: number): number[] {
  const sorted = [...widths].sort((a, b) => a - b);
  let left = room;
  for (const [i, width] of sorted.entries()) {
    const each = Math.floor(left / (sorted.length - i));
    if (width > each) return widths.map((w) => Math.min(w, Math.max(LEAST, each)));
    left -= width;
  }
  return widths;
}

export interface TopLayout { body: Rect; buttons: { x: number; width: number }[] }

export function layoutTop(wished: number[], screen: number, narrow: boolean): TopLayout {
  const most = screen - 2 * SIDE, around = START + END + BETWEEN * Math.max(0, wished.length - 1);
  const widths = fit(wished, most - around), needed = widths.length ? around + widths.reduce((a, b) => a + b, 0) : EMPTY;
  const width = narrow ? Math.min(most, needed) : most, body = { x: Math.round((screen - width) / 2), y: GAP, width, height: HEIGHT };
  let x = body.x + START;
  return { body, buttons: widths.map((width) => { const at = x; x += width + BETWEEN; return { x: at, width }; }) };
}
