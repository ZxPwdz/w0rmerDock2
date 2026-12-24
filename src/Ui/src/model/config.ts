// The settings file as the pages see it. The host's half is src/Host/Models/DockConfig.cs.
import type { HoverLight } from '../theme/theme';

export type Edge = 'bottom' | 'top';
export type HoverMode = 'pop' | 'wave' | 'lift' | 'tilt' | 'jelly' | 'none';
/** What icons do under the mouse, in words. */
export const hoverModes: [HoverMode, string][] = [
  ['pop', 'Pop up'], ['wave', 'Wave'], ['lift', 'Lift off'], ['tilt', 'Tilt'], ['jelly', 'Jelly'], ['none', 'Stay put'],
];
export type IconShape = 'tile' | 'round' | 'free';

export interface Item {
  id: string;
  kind: 'app' | 'folder';
  name: string;
  target?: string;
  icon?: string;
  iconShape?: IconShape;
  hotkey?: string;
  items?: Item[];
}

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
  showNames: boolean;
  showSystemInfo: boolean;
  /** How strong and fast everything moves that moves by itself: 1 is as the look was made, 0 a still picture. */
  animations: number;
  iconFolders: string[];
  items: Item[];
}

/** A spot for an item: on the bar, or inside a folder. The index counts without the item being moved. */
export interface Place {
  folder?: string;
  index: number;
}

const newId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 10);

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

/** Folders hold apps only, so a folder dropped into a folder hands over its contents. */
const appsIn = (added: Item[]) => added.flatMap((item) => (item.kind === 'folder' ? (item.items ?? []) : [item]));

export function insertItems(items: Item[], added: Item[], place: Place): Item[] {
  if (!place.folder) return insertAt(items, place.index, added);
  return items.map((item) =>
    item.id === place.folder ? { ...item, items: insertAt(item.items ?? [], place.index, appsIn(added)) } : item);
}

export function moveItem(items: Item[], id: string, place: Place): Item[] {
  const item = findItem(items, id);
  if (!item || place.folder === id) return items;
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
  if (!item || !onto || id === ontoId) return items;
  if (onto.kind === 'folder') return moveItem(items, id, { folder: ontoId, index: onto.items?.length ?? 0 });
  const folder: Item = { id: newId(), kind: 'folder', name: folderName, items: [onto, ...appsIn([item])] };
  return removeItem(items, id).map((i) => (i.id === ontoId ? folder : i));
}

/** Puts a folder's apps back on the bar where the folder was. */
export const ungroup = (items: Item[], id: string): Item[] =>
  items.flatMap((item) => (item.id === id ? (item.items ?? []) : [item]));

export const newFolder = (name = 'New folder'): Item => ({ id: newId(), kind: 'folder', name, items: [] });
