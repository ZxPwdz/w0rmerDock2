import type { OneWindow } from '../open/choice';
import type { Say } from '../open/bars';
import type { Rect } from '../dock/layout';
import type { Toast } from '../dock/ui';
import { createStore } from '../model/createStore';
import type { Theme } from '../theme/theme';

/** What is going on at the bar right now. None of this is saved. */
interface Top {
  /** Without a window it is the menu of the bar itself. Each has a number, so that one asked for again shows what is true by then. */
  menu: { nr: number; on?: OneWindow; at: Rect } | null;
  /** The window whose title shows in full. */
  titled: number | null;
  /** A message, and what it is shown below. */
  toast: (Toast & { at: Rect }) | null;
  /** A look that is only being tried on. */
  trying: Theme | null;
}

export const top = createStore<Top>({ menu: null, titled: null, toast: null, trying: null });

let menus = 0;
export const openMenu = (menu: { on?: OneWindow; at: Rect }) => top.set({ toast: null, menu: { nr: ++menus, ...menu } });
export const closeMenu = () => { if (top.get().menu) top.set({ menu: null }); };

/** Says something at the spot it is about. */
export const sayAt = (at: Rect): Say => (text, undo) => top.set({ toast: { at, text, ...(undo && { actions: [{ label: 'Undo', act: undo }] }) } });
