// Everything you can do to the dock, wherever it is started from: a click, a menu, the tray or a drop.
import { host } from '../bridge/host';
import { findItem, folderOf, insertItems, moveItem, newFolder, removeItem, ungroup, updateItem, type Item } from '../model/config';
import { getState, saveItems } from '../model/store';
import type { Rect } from './layout';
import { showToast, ui } from './ui';

const items = () => getState().config.items;
export const item = (id: string) => findItem(items(), id);

const AT_THE_END = Number.MAX_SAFE_INTEGER;

export async function open(id: string, admin = false) {
  const problem = await host.call('item.open', { id, admin });
  if (!problem) return;
  showToast(problem, {
    seconds: 10,
    actions: [{ label: 'Fix…', act: () => void fix(id) }, { label: 'Remove', act: () => remove(id) }],
  });
}

/** Points an app whose program has moved to where it is now. Name, icon and hotkey stay. */
export async function fix(id: string) {
  const [found] = await host.call('pick.apps'), app = item(id);
  if (!found || !app) return;
  const icon = app.icon ? {} : { icon: found.icon, iconShape: found.iconShape };
  saveItems(updateItem(items(), id, { target: found.target, ...icon }));
}

export async function addApps(folder?: string) {
  const added = await host.call('pick.apps');
  if (added.length) saveItems(insertItems(items(), added, { folder, index: AT_THE_END }));
}

export function addFolder() {
  const folder = newFolder();
  saveItems([...items(), folder]);
  ui.set({ folder: folder.id, naming: true, menu: null, popover: null });
}

export function change(id: string, to: Partial<Item>) {
  saveItems(updateItem(items(), id, to));
}

export function remove(id: string, from?: Rect | null) {
  const before = items(), gone = item(id);
  if (!gone) return;
  saveItems(removeItem(before, id));
  if (from) ui.set({ leaving: { item: gone, from } });
  showToast(`Removed ${gone.name}`, { actions: [{ label: 'Undo', act: () => saveItems(before) }] });
}

/** Puts an app from a folder on the bar, right behind the folder. */
export function takeOut(id: string) {
  const folder = folderOf(items(), id);
  if (folder) saveItems(moveItem(items(), id, { index: items().indexOf(folder) + 1 }));
}

export function dissolve(id: string) {
  const before = items(), folder = item(id);
  saveItems(ungroup(before, id));
  if (folder) showToast(`Ungrouped ${folder.name}`, { actions: [{ label: 'Undo', act: () => saveItems(before) }] });
}
