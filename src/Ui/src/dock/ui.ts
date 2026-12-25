import type { Item } from '../model/config';
import { createStore } from '../model/createStore';
import type { Rect } from './layout';

export interface Toast {
  text: string;
  /** Messages with the same id replace each other in place. */
  id?: string;
  actions?: { label: string; act: () => void }[];
  seconds?: number;
  /** Too important to be missed: the dock stays in front of other windows until it is read. */
  raise?: boolean;
}

/** Where whatever is being dragged would land. "gap" is the slot held open for it. */
export type Over =
  | { kind: 'bar'; gap: number }
  | { kind: 'onto'; id: string; gap: number | null; ready: boolean }
  | { kind: 'panel'; gap: number }
  | { kind: 'away' };

export interface Drag {
  /** Null when files come in from another program. */
  item: Item | null;
  over: Over;
}

/** "file" is something in the Windows folder that is open; its id is the one its cell has. "windows" lists those of a program that is "open". */
export type Menu = { kind: Item['kind'] | 'file' | 'windows'; id: string; anchor: Rect } | { kind: 'bar'; anchor: Rect };
/** For "dock" the id is that of the dock to rename; the search needs none. */
export type Popover = { kind: 'name' | 'hotkey' | 'icon' | 'dock' | 'search'; id: string; anchor: Rect };

/** What is open on the dock right now. None of this is saved. */
export interface Ui {
  hovered: string | null;
  folder: string | null;
  /** What is in the open folder, if it is a real Windows folder. */
  live: { id: string; files: Item[] } | null;
  /** The open folder's name is being typed. */
  naming: boolean;
  menu: Menu | null;
  popover: Popover | null;
  toast: Toast | null;
  drag: Drag | null;
  /** An icon on its way out: it shrinks away, into another icon if there is one. */
  leaving: { item: Item; from: Rect; to?: { x: number; y: number } } | null;
  /** Where the mouse let go of an icon that now sits in the open folder. */
  landed: { id: string; x: number; y: number } | null;
  /** An app that is being started right now, in a look that opens a portal around it: the middle and the size of its icon. */
  launch: { id: string; key: number; at: { x: number; y: number; size: number } } | null;
  /** The mouse is at the dock, or was a moment ago. See autohide.ts. */
  near: boolean;
}

export const ui = createStore<Ui>({
  hovered: null, folder: null, live: null, naming: false, menu: null, popover: null, toast: null, drag: null, leaving: null, landed: null, launch: null, near: true,
});

export const closeEverything = () => ui.set({ folder: null, naming: false, menu: null, popover: null, ...(ui.get().toast?.raise && { toast: null }) });

/** Esc closes one thing at a time, starting with what lies on top. */
export function closeTopmost() {
  const { menu, popover, folder } = ui.get();
  if (menu || popover) ui.set({ menu: null, popover: null });
  else if (folder) ui.set({ folder: null, naming: false });
}

export const showToast = (text: string, more: Omit<Toast, 'text'> = {}) => ui.set({ toast: { text, ...more } });
