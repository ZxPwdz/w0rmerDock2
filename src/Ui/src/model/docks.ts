// Several docks to switch between, such as work, games and editing. Each has its own icons and look; everything else, such
// as the size, they share. Pure functions: settings in, changed settings out.
import { newId, type Config, type DockPage, type Item } from './config';

type Change = Required<Pick<Config, 'docks' | 'dock' | 'items' | 'theme'>>;

export const docksOf = (config: Config): DockPage[] => (config.docks?.length ? config.docks : [{ id: 'main', name: 'Main' }]);

export const dockInUse = (config: Config): DockPage => docksOf(config).find((d) => d.id === config.dock) ?? docksOf(config)[0];

/** All docks, with the icons and look of the one in use put away as well. */
const putAway = (config: Config): DockPage[] => {
  const { id } = dockInUse(config);
  return docksOf(config).map((d) => (d.id === id ? { ...d, items: config.items, theme: config.theme } : d));
};

const takeOut = (config: Config, docks: DockPage[], id: string): Change => {
  const next = docks.find((d) => d.id === id)!;
  return { docks: docks.map((d) => (d.id === id ? { id, name: d.name } : d)), dock: id, items: next.items ?? [], theme: next.theme ?? config.theme };
};

/** Null if it is in use already, or there is no such dock. */
export function switchTo(config: Config, id: string): Change | null {
  if (id === dockInUse(config).id || !docksOf(config).some((d) => d.id === id)) return null;
  return takeOut(config, putAway(config), id);
}

/** The dock so many further on. After the last comes the first. */
export function neighbour(config: Config, by: number): DockPage {
  const docks = docksOf(config), at = docks.indexOf(dockInUse(config));
  return docks[(((at + by) % docks.length) + docks.length) % docks.length];
}

/** The same icons once more. A hotkey can only belong to one of them, so the first keeps it. */
const again = (items: Item[]): Item[] =>
  items.map(({ hotkey: _, ...item }) => ({ ...item, id: newId(), ...(item.items && { items: again(item.items) }) }));

/** A dock right behind the one in use, empty or with the same icons, and switches to it. It starts with the same look. */
export function addDock(config: Config, name: string, copy = false): Change {
  const added: DockPage = { id: newId(), name, theme: config.theme, items: copy ? again(config.items) : [] };
  const docks = putAway(config), at = docks.findIndex((d) => d.id === dockInUse(config).id) + 1;
  return takeOut(config, [...docks.slice(0, at), added, ...docks.slice(at)], added.id);
}

/** Removes the dock in use. Null if it is the only one. */
export function removeDock(config: Config): Change | null {
  const docks = docksOf(config), { id } = dockInUse(config);
  if (docks.length < 2) return null;
  const next = neighbour(config, id === docks[0].id ? 1 : -1);
  return takeOut(config, docks.filter((d) => d.id !== id), next.id);
}

export const renameDock = (config: Config, id: string, name: string): Pick<Change, 'docks' | 'dock'> =>
  ({ docks: docksOf(config).map((d) => (d.id === id ? { ...d, name } : d)), dock: dockInUse(config).id });
