// What the right-click menus offer. The components only draw this.
import { host } from '../bridge/host';
import { addApps, addFolder, change, dissolve, fix, item, open, remove, takeOut } from '../dock/actions';
import type { Rect } from '../dock/layout';
import { ui, type Menu, type Popover } from '../dock/ui';
import { folderOf } from '../model/config';
import { getState, saveConfig, setState } from '../model/store';
import type { Theme } from '../theme/theme';

export type Entry = 'line' | {
  label: string;
  /** Shown at the right end, for example the hotkey. */
  hint?: string;
  act?: () => void;
  /** Opens another page of the menu instead of doing something. */
  more?: () => Entry[];
  checked?: boolean;
  danger?: boolean;
  strong?: boolean;
  look?: Theme;
  onEnter?: () => void;
};

const canElevate = (target = '') => /\.(exe|lnk|bat|cmd|msc)$/i.test(target);
const isOnDisk = (target = '') => /^([a-z]:|\\\\|shortcuts\\|%)/i.test(target);

const popover = (kind: Popover['kind'], id: string, anchor: Rect) => () => ui.set({ popover: { kind, id, anchor } });

function forApp(id: string, anchor: Rect): Entry[] {
  const app = item(id);
  if (!app) return [];
  const missing = getState().missing.includes(id), inFolder = folderOf(getState().config.items, id);
  return [
    ...(missing ? [{ label: 'Find it again…', act: () => void fix(id), strong: true }] : [{ label: 'Open', act: () => void open(id), strong: true }]),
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

const looks = (): Entry[] => getState().themes.map((look) => ({
  label: look.name,
  look,
  checked: look.id === getState().config.theme,
  onEnter: () => tryLook(look),
  act: () => { saveConfig({ theme: look.id }); tryLook(null); },
}));

function position(): Entry[] {
  const { edge, layer } = getState().config;
  return [
    { label: 'Bottom of the screen', checked: edge === 'bottom', act: () => saveConfig({ edge: 'bottom' }) },
    { label: 'Top of the screen', checked: edge === 'top', act: () => saveConfig({ edge: 'top' }) },
    'line',
    { label: 'On the desktop, behind windows', checked: layer === 'desktop', act: () => saveConfig({ layer: 'desktop' }) },
    { label: 'Always on top', checked: layer === 'top', act: () => saveConfig({ layer: 'top' }) },
  ];
}

const forBar = (): Entry[] => [
  { label: 'Add app…', act: () => void addApps() },
  { label: 'New folder', act: addFolder },
  'line',
  { label: 'Looks', more: looks },
  { label: 'Style Studio…', act: () => void host.call('studio.open') },
  { label: 'Position', more: position },
  'line',
  { label: 'Exit', act: () => void host.call('app.quit') },
];

export const entriesFor = (menu: Menu): Entry[] =>
  menu.kind === 'app' ? forApp(menu.id, menu.anchor) : menu.kind === 'folder' ? forFolder(menu.id, menu.anchor) : forBar();
