// Everything you can do to the dock, wherever it is started from: a click, a menu, the tray or a drop.
import { host, type StartApp } from '../bridge/host';
import { findItem, folderOf, insertItems, moveItem, newFolder, newWidget, removeItem, ungroup, updateItem, type Item, type WidgetKind } from '../model/config';
import { addDock, dockInUse, neighbour, removeDock, renameDock, switchTo } from '../model/docks';
import { getState, saveConfig, saveItems, wornBy } from '../model/store';
import { reach } from '../theme/theme';
import { LARGEST, layoutBar, scaleOf, SMALLEST, type Rect } from './layout';
import { currentRoom } from './room';
import { showToast, ui } from './ui';

const items = () => getState().config.items;
export const item = (id: string) => findItem(items(), id);

const AT_THE_END = Number.MAX_SAFE_INTEGER;

export async function open(id: string, admin = false, another = false) {
  const problem = await host.call('item.open', { id, admin, ...(another && { another }) });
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

export async function addWindowsFolder() {
  const added = await host.call('pick.folder');
  if (added) saveItems([...items(), added]);
}

/** Puts a widget on the dock, or takes it off again. */
export function toggleWidget(kind: WidgetKind) {
  const there = items().find((i) => i.widget === kind);
  if (there) remove(there.id);
  else saveItems([...items(), newWidget(kind)]);
}

export const openNotes = () => void host.call('notes.open', {});

/** A click on a widget: the clock changes its face, the notes open, and everything else has more to say in the Task Manager. */
export function pressWidget({ id, widget, face }: Item) {
  if (widget === 'clock') change(id, { face: face === 'hands' ? undefined : 'hands' });
  else if (widget === 'notes') openNotes();
  else void host.call('app.taskManager').then((problem) => { if (problem) showToast(problem); });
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

/** Lets the dock slide out of the way while it is not needed, or stay. */
export function hideAway(autoHide: boolean) {
  if (autoHide === getState().config.autoHide) return;
  saveConfig({ autoHide });
  if (autoHide) showToast('The dock hides now. Rest the mouse on the line it leaves to call it back.', { id: 'hide', seconds: 5 });
}

/** Turns everything that moves by itself up or down, by one step or to a certain intensity. */
export function animate(to: 'stronger' | 'weaker' | number) {
  const now = getState().config.animations;
  const animations = typeof to === 'number' ? to : Math.max(0, Math.min(1, Math.round(now * 10 + (to === 'stronger' ? 1 : -1)) / 10));
  if (animations !== now) saveConfig({ animations });
  showToast(animations ? `Animations ${Math.round(animations * 100)} %` : 'Animations off', { id: 'animations', seconds: 1.6, actions: [] });
}

// ---- folders that show a real one -------------------------------------------------------------------------------------

/** The last cell stands for all that did not fit. */
export const MORE = 'more';

async function look(folder: Item) {
  const listing = await host.call('live.list', { id: folder.id });
  if (!listing) return null;
  const files = listing.files.map(({ name, changed }): Item =>
    ({ id: `file ${name}`, kind: 'app', name, picture: `live/${folder.id}/${encodeURIComponent(name)}?${Date.parse(changed)}` }));
  return { id: folder.id, files: listing.more ? [...files, { id: MORE, kind: 'app' as const, name: 'Show all', picture: `+${listing.more}` }] : files };
}

/** Opens a folder, or closes it if it is the one that is open. */
export async function toggleFolder(folder: Item) {
  const opens = ui.get().folder !== folder.id;
  const live = opens && folder.live ? await look(folder) : null; // first, so that the panel comes in its final size
  if (opens && folder.live && !live) return showToast(`${folder.name} can't be read right now.`);
  ui.set({ folder: opens ? folder.id : null, live, naming: false, landed: null });
}

/** Something came or went in the Windows folder that is open. */
export async function lookAgain() {
  const { live } = ui.get(), folder = live && item(live.id);
  const now = folder && (await look(folder));
  if (now && ui.get().live?.id === now.id) ui.set({ live: now });
}

export async function openFile(file: Item) {
  const { live } = ui.get();
  const problem = file.id === MORE ? await host.call('item.open', { id: live!.id }) : await host.call('live.open', { name: file.name });
  if (problem) showToast(problem);
  else ui.set({ folder: null, live: null });
}

export async function addFile(file: Item) {
  const added = await host.call('live.add', { name: file.name });
  if (added) saveItems([...items(), added]);
}

// ---- several docks ----------------------------------------------------------------------------------------------------

/** Changes over to other icons. What was open belongs to the old ones, an Undo included. */
function changeOver(to: ReturnType<typeof switchTo>) {
  if (!to) return;
  ui.set({ hovered: null, folder: null, live: null, naming: false, menu: null, popover: null, toast: null });
  saveConfig(to);
}

const config = () => getState().config;
const barMiddle = (): Rect => {
  const look = wornBy(getState()), { bar } = layoutBar(config().items.length, config(), look, { ...currentRoom(), side: reach(look).side });
  return { ...bar, x: bar.x + bar.width / 2, width: 0 };
};

export function openDock(id: string) {
  const to = switchTo(config(), id);
  changeOver(to);
  if (to) showToast(dockInUse(config()).name, { id: 'dock', seconds: 1.4, actions: [] });
}

export const nextDock = (by: number) => openDock(neighbour(config(), by).id);

export const askDockName = (id = dockInUse(config()).id) => ui.set({ popover: { kind: 'dock', id, anchor: barMiddle() } });

export function newDock(copy: boolean) {
  changeOver(addDock(config(), copy ? `${dockInUse(config()).name} 2` : 'New dock', copy));
  askDockName();
}

export const nameDock = (id: string, name: string) => saveConfig(renameDock(config(), id, name));

export function deleteDock() {
  const { docks, dock, items, theme } = config(), { name } = dockInUse(config());
  changeOver(removeDock(config()));
  showToast(`Deleted ${name}`, { actions: [{ label: 'Undo', act: () => changeOver({ docks: docks!, dock: dock!, items, theme }) }] });
}

// ---- the search -------------------------------------------------------------------------------------------------------

/** The hotkey opens the search and puts it away again. */
export function toggleSearch() {
  if (ui.get().popover?.kind === 'search') ui.set({ popover: null });
  else ui.set({ folder: null, live: null, naming: false, menu: null, toast: null, popover: { kind: 'search', id: '', anchor: barMiddle() } });
}

export async function openStartApp(app: StartApp, admin: boolean) {
  const problem = await host.call('apps.open', { ...app, admin });
  if (problem) showToast(problem);
}

export async function addStartApp(app: StartApp) {
  const added = await host.call('apps.add', app);
  if (added) saveItems([...items(), added]);
}

// ---- folders of the dock's own ----------------------------------------------------------------------------------------

export function dissolve(id: string) {
  const before = items(), folder = item(id);
  saveItems(ungroup(before, id));
  if (folder) showToast(`Ungrouped ${folder.name}`, { actions: [{ label: 'Undo', act: () => saveItems(before) }] });
}
