// The settings file as the pages see it. The host's half is src/Host/Models/DockConfig.cs.
import type { Divider, HoverLight } from '../theme/theme';

export type Edge = 'bottom' | 'top';
export type HoverMode = 'pop' | 'wave' | 'lift' | 'tilt' | 'jelly' | 'none';
/** What icons do under the mouse, in words. */
export const hoverModes: [HoverMode, string][] = [
  ['pop', 'Pop up'], ['wave', 'Wave'], ['lift', 'Lift off'], ['tilt', 'Tilt'], ['jelly', 'Jelly'], ['none', 'Stay put'],
];
export type IconShape = 'tile' | 'round' | 'free';

export type WidgetKind = 'clock' | 'cpu' | 'gpu' | 'memory' | 'notes';
/** Little instruments for the bar, by the name they get there. */
export const widgets: [WidgetKind, string][] = [['clock', 'Clock'], ['cpu', 'Processor'], ['gpu', 'Graphics'], ['memory', 'Memory'], ['notes', 'Notes']];

export type PanelKind = 'clock' | 'system' | 'network' | 'drives' | 'calendar' | 'note';
/** What can be put on the desktop itself. */
export const panelKinds: [PanelKind, string][] = [
  ['clock', 'Clock'], ['system', 'System'], ['network', 'Network'], ['drives', 'Drives'], ['calendar', 'Calendar'], ['note', 'Note'],
];

/** A panel on the desktop, wherever it was put. */
export interface DeskPanel {
  id: string;
  kind: PanelKind;
  /** Its upper left corner, counted from that of the part of the screen that is free for windows. */
  x: number;
  y: number;
  /** 1 is as large as it was made. */
  size: number;
  /** Only what it shows, without the look's frame behind it. */
  bare?: boolean;
  /** The id of the note it shows. */
  note?: string;
}

/** A program somebody has decided about, by the id an OpenApp has. The name is for when it isn't open. */
export interface OpenChoice { id: string; name: string; show: boolean }

/** Which programs show themselves for as long as they have a window open. */
export interface OpenFilter {
  apps: OpenChoice[];
  /** Whether all the others show as well. */
  others: boolean;
}

/** The slim bar at the top of the screen, with what is open. */
export interface TopBar extends OpenFilter {
  on: boolean;
  /** The id of its look. Empty for the one the dock has. */
  theme: string;
  /** Slides away while it is not needed. Otherwise windows keep below it. */
  autoHide: boolean;
  /** Only as wide as what is on it, instead of as wide as the screen. */
  narrow: boolean;
}

export interface Item {
  id: string;
  /**
   * A divider stands between two groups of icons. It has no name, and what it looks like is the same for all of them.
   * "open" is a program that shows only for as long as it has a window. The page adds it, and it is never saved.
   */
  kind: 'app' | 'folder' | 'widget' | 'divider' | 'open';
  name: string;
  target?: string;
  icon?: string;
  iconShape?: IconShape;
  hotkey?: string;
  items?: Item[];
  /** The target is a Windows folder, and a click shows what is in it instead of opening Explorer. */
  live?: boolean;
  widget?: WidgetKind;
  /** How a clock tells the time. */
  face?: 'digits' | 'hands';
  /** Where the picture of something comes from that is not kept on the dock, such as a file in a live folder. Never saved. */
  picture?: string;
}

/** One of several docks. The one in use has its icons and look in the settings themselves, the others keep them here. */
export interface DockPage { id: string; name: string; theme?: string; items?: Item[] }

export interface Config {
  version: number;
  theme: string;
  edge: Edge;
  edgeMargin: number;
  layer: 'desktop' | 'top';
  plateSize: number;
  gap: number;
  hover: HoverMode;
  hoverScale: number;
  /** "look" leaves it to the look which light an icon gets under the mouse. */
  hoverLight: 'look' | HoverLight;
  /** "look" leaves it to the look what the dividers between icons are like. */
  divider: 'look' | Divider;
  showNames: boolean;
  showSystemInfo: boolean;
  /** Slides away while it is not needed, and stays in front of other windows. */
  autoHide: boolean;
  /** A dot under every app with an open window, and a click brings that to the front. */
  showRunning: boolean;
  /** What shows at the end of the bar while it has a window open, although it has no icon on the bar. */
  open: OpenFilter;
  top: TopBar;
  /** Opens the search from anywhere. Empty for none. */
  searchHotkey: string;
  /** Opens the notes from anywhere. Empty for none. */
  notesHotkey: string;
  /** How strong and fast everything moves that moves by itself: 1 is as the look was made, 0 a still picture. */
  animations: number;
  iconFolders: string[];
  items: Item[];
  /** Once there is more than one dock. See docks.ts. */
  docks?: DockPage[];
  dock?: string;
  /** The panels on the desktop itself, the last one in front. */
  desk: DeskPanel[];
  /** They can't be dragged by accident. */
  deskLocked: boolean;
}

/** A spot for an item: on the bar, or inside a folder. The index counts without the item being moved. */
export interface Place {
  folder?: string;
  index: number;
}

export const newId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 10);

export function findItem(items: Item[], id: string): Item | undefined {
  for (const item of items) {
    if (item.id === id) return item;
    const inside = item.items?.find((i) => i.id === id);
    if (inside) return inside;
  }
  return undefined;
}

/** The folder an item is in, if any. */
export const folderOf = (items: Item[], id: string) =>
  items.find((item) => item.items?.some((inside) => inside.id === id));

export const updateItem = (items: Item[], id: string, change: Partial<Item>): Item[] =>
  items.map((item) =>
    item.id === id ? { ...item, ...change }
    : item.items ? { ...item, items: item.items.map((i) => (i.id === id ? { ...i, ...change } : i)) }
    : item);

/** Takes an item out. A folder that loses its last app this way goes too. */
export function removeItem(items: Item[], id: string): Item[] {
  return items.flatMap((item) => {
    if (item.id === id) return [];
    if (!item.items?.some((i) => i.id === id)) return [item];
    const rest = item.items.filter((i) => i.id !== id);
    return rest.length ? [{ ...item, items: rest }] : [];
  });
}

const insertAt = <T,>(list: T[], index: number, added: T[]) => {
  const at = Math.max(0, Math.min(index, list.length));
  return [...list.slice(0, at), ...added, ...list.slice(at)];
};

/** Whether a click opens a panel with something in it. */
export const opensPanel = (item: Item) => item.kind === 'folder' || !!item.live;

/** What goes into no folder and makes none. */
const staysOnBar = ({ kind }: Item) => kind === 'widget' || kind === 'divider';

/** Folders hold apps only, so a folder dropped into a folder hands over its contents. */
const appsIn = (added: Item[]) => added.flatMap((item) => (item.kind === 'folder' ? (item.items ?? []) : item.kind === 'app' ? [item] : []));

export function insertItems(items: Item[], added: Item[], place: Place): Item[] {
  if (!place.folder) return insertAt(items, place.index, added);
  return items.map((item) =>
    item.id === place.folder ? { ...item, items: insertAt(item.items ?? [], place.index, appsIn(added)) } : item);
}

export function moveItem(items: Item[], id: string, place: Place): Item[] {
  const item = findItem(items, id);
  if (!item || place.folder === id || (place.folder && staysOnBar(item))) return items;
  // Within one folder, take it out by hand: removeItem would drop a folder holding only this one.
  if (place.folder && folderOf(items, id)?.id === place.folder) {
    return items.map((folder) =>
      folder.id === place.folder
        ? { ...folder, items: insertAt(folder.items!.filter((i) => i.id !== id), place.index, [item]) }
        : folder);
  }
  return insertItems(removeItem(items, id), [item], place);
}

/** Drops one item onto another: into it if that is a folder, otherwise into a new folder with both. */
export function mergeItems(items: Item[], id: string, ontoId: string, folderName = 'New folder'): Item[] {
  const item = findItem(items, id);
  const onto = items.find((i) => i.id === ontoId);
  if (!item || !onto || id === ontoId || staysOnBar(item) || staysOnBar(onto)) return items;
  if (onto.kind === 'folder') return moveItem(items, id, { folder: ontoId, index: onto.items?.length ?? 0 });
  const folder: Item = { id: newId(), kind: 'folder', name: folderName, items: [onto, ...appsIn([item])] };
  return removeItem(items, id).map((i) => (i.id === ontoId ? folder : i));
}

/** Puts a folder's apps back on the bar where the folder was. */
export const ungroup = (items: Item[], id: string): Item[] =>
  items.flatMap((item) => (item.id === id ? (item.items ?? []) : [item]));

export const newFolder = (name = 'New folder'): Item => ({ id: newId(), kind: 'folder', name, items: [] });

export const newWidget = (widget: WidgetKind): Item => ({ id: newId(), kind: 'widget', widget, name: widgets.find(([kind]) => kind === widget)![1] });

export const newDivider = (): Item => ({ id: newId(), kind: 'divider', name: '' });

export const withoutDividers = (items: Item[]) => items.filter((i) => i.kind !== 'divider');

/**
 * Folders first, then apps, then widgets, with a divider between one group and the next. Within a group everything keeps
 * its order. "folders" are the ids of the apps that are a Windows folder.
 */
export function sortIntoGroups(items: Item[], folders: string[]): Item[] {
  const groups: Item[][] = [[], [], []];
  for (const item of withoutDividers(items)) groups[opensPanel(item) || folders.includes(item.id) ? 0 : item.kind === 'widget' ? 2 : 1].push(item);
  return groups.filter((group) => group.length).flatMap((group, i) => (i ? [newDivider(), ...group] : group));
}
