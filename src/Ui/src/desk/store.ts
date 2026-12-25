import type { Point } from '../dock/geometry';
import type { Rect } from '../dock/layout';
import type { Toast } from '../dock/ui';
import { createStore } from '../model/createStore';
import { remembered } from './contents';
import type { Lines } from './place';

/** What is going on on the desktop right now. None of this is saved. */
interface Desk {
  /** The panel that is being dragged, where it is, and the lines it has been drawn to. */
  moving: (Point & { id: string; lines: Lines }) | null;
  /** The panel whose menu is open, and where it was asked for. */
  menu: (Point & { id: string }) | null;
  /** A message, and what it is shown below. */
  toast: (Toast & { at: Rect }) | null;
  /** How much room the text of each note takes, by the id of its panel. */
  notes: Record<string, number>;
}

export const desk = createStore<Desk>({ moving: null, menu: null, toast: null, notes: remembered().notes });

/** Where a card has more room, seen from here: "top" means below. */
export const roomier = ({ y, height }: Rect) => (y + height / 2 > innerHeight / 2 ? 'bottom' : 'top');

export const say = (at: Rect, text: string, more: Omit<Toast, 'text'> = {}) => desk.set({ toast: { at, text, ...more } });
