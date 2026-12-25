// What the right-click menus offer. The components only draw this.
import { host } from '../bridge/host';
import {
  addApps, addDivider, addFile, addFolder, addWindowsFolder, animate, askDockName, change, deleteDock, dissolve, fix, guest, hideAway, item, MORE, newDock, open, openDock, openFile,
  openNotes, pressWidget, remove, removeDividers, resize, say, sortIcons, takeOut, toggleFolder, toggleSearch, toggleWidget,
} from '../dock/actions';
import { scaleOf, type Rect } from '../dock/layout';
import { ui, type Menu, type Popover } from '../dock/ui';
import { folderOf, hoverModes, widgets } from '../model/config';
import { dockInUse, docksOf } from '../model/docks';
import { getState, saveConfig, setState } from '../model/store';
import { dividers, hoverLights, lookGroups, type Theme } from '../theme/theme';
import { onDock } from '../open/bars';
import { entriesForOpen, programEntries } from '../open/entries';
import { listedNow } from '../open/listed';
import { topEntries } from '../top/entries';
import { deskPanels } from './deskEntries';
import type { Entry } from './MenuList';

const canElevate = (target = '') => /\.(exe|lnk|bat|cmd|msc)$/i.test(target);
const isOnDisk = (target = '') => /^([a-z]:|\\\\|shortcuts\\|%)/i.test(target);

const popover = (kind: Popover['kind'], id: string, anchor: Rect) => () => ui.set({ popover: { kind, id, anchor } });

function forApp(id: string, anchor: Rect): Entry[] {
  const app = item(id);
  if (!app) return [];
  const { config, folders } = getState(), missing = getState().missing.includes(id), inFolder = folderOf(config.items, id);
  const running = config.showRunning && getState().running.includes(id);
  return [
    ...(missing ? [{ label: 'Find it again…', act: () => void fix(id), strong: true }]
      : app.live ? [{ label: 'Open', act: () => void toggleFolder(app), strong: true }, { label: 'Open in Explorer', act: () => void open(id) }]
      : running ? [{ label: 'Bring to the front', act: () => void open(id), strong: true }, { label: 'Open another', hint: 'Shift + click', act: () => void open(id, false, true) }]
      : [{ label: 'Open', act: () => void open(id), strong: true }]),
    ...(!inFolder && folders.includes(id) ? [{ label: 'Show contents on the dock', checked: app.live, act: () => change(id, { live: app.live ? undefined : true }) }] : []),
    ...(canElevate(app.target) && !missing ? [{ label: 'Run as administrator', act: () => void open(id, true) }] : []),
    ...(isOnDisk(app.target) && !missing ? [{ label: 'Show in Explorer', act: () => void host.call('item.reveal', { id }) }] : []),
    'line',
    { label: 'Rename…', act: popover('name', id, anchor) },
    { label: 'Change icon…', act: popover('icon', id, anchor) },
    { label: 'Hotkey…', hint: app.hotkey, act: popover('hotkey', id, anchor) },
    'line',
    ...(inFolder ? [{ label: 'Take out of folder', act: () => takeOut(id) }] : []),
    { label: 'Remove', danger: true, act: () => remove(id, anchor) },
  ];
}

function forWidget(id: string, anchor: Rect): Entry[] {
  const widget = item(id);
  if (!widget) return [];
  const hands = widget.face === 'hands';
  return [
    ...(widget.widget === 'clock'
      ? [{ label: 'Digits', checked: !hands, act: () => change(id, { face: undefined }) }, { label: 'Hands', checked: hands, act: () => change(id, { face: 'hands' }) }]
      : widget.widget === 'notes' ? [{ label: 'Open the notes', act: openNotes, strong: true }]
      : [{ label: 'Open the Task Manager', act: () => pressWidget(widget), strong: true }]),
    'line',
    { label: 'Remove', danger: true, act: () => remove(id, anchor) },
  ];
}

/** What dividers look like, which is the same for all of them. */
const dividerKinds = (stay?: boolean): Entry[] => ([['look', 'As in the look'], ...dividers] as const).map(([kind, label]) =>
  ({ label, stay, checked: getState().config.divider === kind, act: () => saveConfig({ divider: kind }) }));

function forOpen(id: string): Entry[] {
  const app = guest(id);
  return app ? entriesForOpen(app, { bar: onDock, say }) : [];
}

const forDivider = (id: string, anchor: Rect): Entry[] => [...dividerKinds(), 'line', { label: 'Remove', danger: true, act: () => remove(id, anchor) }];

function forFile(id: string): Entry[] {
  const file = ui.get().live?.files.find((f) => f.id === id);
  if (!file) return [];
  if (id === MORE) return [{ label: 'Open in Explorer', act: () => void openFile(file), strong: true }];
  return [
    { label: 'Open', act: () => void openFile(file), strong: true },
    { label: 'Show in Explorer', act: () => void host.call('live.reveal', { name: file.name }) },
    'line',
    { label: 'Add to the dock', act: () => void addFile(file) },
  ];
}

function forFolder(id: string, anchor: Rect): Entry[] {
  const folder = item(id);
  if (!folder) return [];
  return [
    { label: 'Open', act: () => ui.set({ folder: id }), strong: true },
    { label: 'Add app…', act: () => void addApps(id) },
    'line',
    { label: 'Rename', act: () => ui.set({ folder: id, naming: true }) },
    { label: 'Change icon…', act: popover('icon', id, anchor) },
    ...(folder.icon ? [{ label: 'Show what is inside', act: () => change(id, { icon: undefined, iconShape: undefined }) }] : []),
    'line',
    { label: 'Ungroup', act: () => dissolve(id) },
    { label: 'Remove', danger: true, act: () => remove(id, anchor) },
  ];
}

const tryLook = (look: Theme | null) => setState({ preview: look });

const looks = (): Entry[] => lookGroups(getState().themes).flatMap(({ title, special, looks }) => [
  { title, special },
  ...looks.map((look) => ({
    label: look.name,
    look,
    checked: look.id === getState().config.theme,
    onEnter: () => tryLook(look),
    act: () => { saveConfig({ theme: look.id }); tryLook(null); },
  })),
]);

const sizes: [name: string, icons: number][] = [['Tiny', 28], ['Small', 40], ['Normal', 52], ['Large', 64], ['Huge', 80]];

const size = (): Entry[] => [
  { label: 'Larger', hint: 'Ctrl + wheel', stay: true, act: () => resize('larger') },
  { label: 'Smaller', stay: true, act: () => resize('smaller') },
  'line',
  ...sizes.map(([label, icons]) => ({
    label, hint: `${Math.round(scaleOf(icons) * 100)} %`, stay: true, checked: getState().config.plateSize === icons, act: () => resize(icons),
  })),
];

const intensities: [name: string, animations: number][] = [['Off', 0], ['Calm', 0.3], ['Medium', 0.6], ['Full', 1]];

const animations = (): Entry[] => [
  { label: 'Stronger', stay: true, act: () => animate('stronger') },
  { label: 'Weaker', stay: true, act: () => animate('weaker') },
  'line',
  ...intensities.map(([label, animations]) => ({
    label, hint: `${animations * 100} %`, stay: true, checked: getState().config.animations === animations, act: () => animate(animations),
  })),
];

const hover = (): Entry[] => {
  const { hover, hoverLight } = getState().config;
  return [
    { title: 'Movement' },
    ...hoverModes.map(([mode, label]) => ({ label, checked: hover === mode, act: () => saveConfig({ hover: mode }) })),
    { title: 'Light' },
    { label: 'As in the look', checked: hoverLight === 'look', act: () => saveConfig({ hoverLight: 'look' }) },
    ...hoverLights.map(([light, label]) => ({ label, checked: hoverLight === light, act: () => saveConfig({ hoverLight: light }) })),
  ];
};

function position(): Entry[] {
  const { edge, layer, autoHide } = getState().config, put = (layer: 'desktop' | 'top') => () => { saveConfig({ layer }); hideAway(false); };
  return [
    { label: 'Bottom of the screen', checked: edge === 'bottom', act: () => saveConfig({ edge: 'bottom' }) },
    { label: 'Top of the screen', checked: edge === 'top', act: () => saveConfig({ edge: 'top' }) },
    'line',
    { label: 'On the desktop, behind windows', checked: !autoHide && layer === 'desktop', act: put('desktop') },
    { label: 'Always on top', checked: !autoHide && layer === 'top', act: put('top') },
    { label: 'Hidden until needed', checked: autoHide, act: () => hideAway(true) },
  ];
}

const sorting = (): Entry[] => [
  { label: 'Sort into folders, apps and widgets', act: sortIcons },
  'line',
  ...dividerKinds(true),
  ...(getState().config.items.some((i) => i.kind === 'divider') ? ['line' as const, { label: 'Remove all', danger: true, act: removeDividers }] : []),
];

const addWidget = (): Entry[] => widgets.map(([kind, label]) =>
  ({ label, stay: true, checked: getState().config.items.some((i) => i.widget === kind), act: () => toggleWidget(kind) }));

function docks(): Entry[] {
  const { config } = getState(), all = docksOf(config), { id } = dockInUse(config);
  return [
    ...all.map((dock) => ({ label: dock.name, checked: dock.id === id, act: () => openDock(dock.id) })),
    'line',
    { label: 'New dock…', act: () => newDock(false) },
    { label: 'Copy this dock…', act: () => newDock(true) },
    { label: 'Rename this dock…', act: () => askDockName() },
    ...(all.length > 1 ? [{ label: 'Delete this dock', danger: true, act: deleteDock }] : []),
  ];
}

/** "x" is where the mouse was, for what goes between two icons. */
const add = (x: number): Entry[] => [
  { label: 'App…', act: () => void addApps() },
  { label: 'Windows folder…', act: () => void addWindowsFolder() },
  { label: 'Folder', act: addFolder },
  { label: 'Widget', more: addWidget },
  { label: 'Divider', act: () => addDivider(x) },
];

const forBar = (x: number): Entry[] => [
  { label: 'Add', more: () => add(x) },
  { label: 'Dividers', more: sorting },
  { label: 'Open windows', more: () => programEntries(onDock, listedNow()) },
  'line',
  { label: 'Search…', hint: getState().config.searchHotkey, act: toggleSearch },
  { label: 'Notes…', hint: getState().config.notesHotkey, act: openNotes },
  { label: 'Docks', more: docks },
  { label: 'Desktop panels', more: deskPanels },
  { label: 'Bar at the top', more: topEntries },
  'line',
  { label: 'Looks', more: looks },
  { label: 'Style Studio…', act: () => void host.call('studio.open') },
  'line',
  { label: 'Size', more: size },
  { label: 'Hover effects', more: hover },
  { label: 'Animations', more: animations },
  { label: 'Position', more: position },
  'line',
  { label: 'Exit', act: () => void host.call('app.quit') },
];

export function entriesFor(menu: Menu): Entry[] {
  if (menu.kind === 'app') return forApp(menu.id, menu.anchor);
  if (menu.kind === 'folder') return forFolder(menu.id, menu.anchor);
  if (menu.kind === 'widget') return forWidget(menu.id, menu.anchor);
  if (menu.kind === 'divider') return forDivider(menu.id, menu.anchor);
  if (menu.kind === 'open') return forOpen(menu.id);
  return menu.kind === 'file' ? forFile(menu.id) : forBar(menu.anchor.x);
}
