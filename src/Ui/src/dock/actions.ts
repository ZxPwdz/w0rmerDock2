// Everything you can do to the dock, wherever it is started from: a click, a menu, the tray or a drop.
import { host } from '../bridge/host';
import { findItem, folderOf, insertItems, moveItem, newFolder, removeItem, ungroup, updateItem, type Item } from '../model/config';
import { getState, saveConfig, saveItems, wornBy } from '../model/store';
import { reach } from '../theme/theme';
import { LARGEST, layoutBar, scaleOf, SMALLEST, type Rect } from './layout';
import { currentRoom } from './room';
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

/** The size icons have when the dock is to be this large, which is less when they would not all fit on the screen. */
export function fittingSize(plateSize: number) {
  const { config } = getState(), look = wornBy(getState());
  return layoutBar(config.items.length, { ...config, plateSize }, look, { ...currentRoom(), side: reach(look).side }).size;
}

/** Makes the whole dock larger or smaller, by one step or to a certain size of its icons. */
export function resize(to: 'larger' | 'smaller' | number) {
  const now = fittingSize(getState().config.plateSize); // what is seen, not what was wished for
  const wanted = Math.max(SMALLEST, Math.min(LARGEST, typeof to === 'number' ? to : now + (to === 'larger' ? 2 : -2)));
  const plateSize = Math.min(wanted, Math.max(SMALLEST, fittingSize(wanted)));
  if (plateSize !== getState().config.plateSize) saveConfig({ plateSize });
  const full = plateSize < wanted ? ', the most that fits' : '';
  showToast(`Dock size ${Math.round(scaleOf(plateSize) * 100)} %${full}`, { id: 'size', seconds: 1.6, actions: [] });
}

/** Turns everything that moves by itself up or down, by one step or to a certain intensity. */
export function animate(to: 'stronger' | 'weaker' | number) {
  const now = getState().config.animations;
  const animations = typeof to === 'number' ? to : Math.max(0, Math.min(1, Math.round(now * 10 + (to === 'stronger' ? 1 : -1)) / 10));
  if (animations !== now) saveConfig({ animations });
  showToast(animations ? `Animations ${Math.round(animations * 100)} %` : 'Animations off', { id: 'animations', seconds: 1.6, actions: [] });
}

export function dissolve(id: string) {
  const before = items(), folder = item(id);
  saveItems(ungroup(before, id));
  if (folder) showToast(`Ungrouped ${folder.name}`, { actions: [{ label: 'Undo', act: () => saveItems(before) }] });
}
