// What the search above the dock finds: apps on any of the docks first, then the rest of the Start menu.
import type { StartApp } from '../bridge/host';
import type { Config, Item } from '../model/config';
import { dockInUse, docksOf } from '../model/docks';
import { simple } from './search';

export interface Hit {
  name: string;
  /** Where it is: on this dock, on another one, or in the Start menu. */
  where: string;
  item?: Item;
  app?: StartApp;
}

/** How well a name fits what was typed, 0 for not at all. Both "stud" and "vs" find Visual Studio. */
export function fit(name: string, typed: string): number {
  const words = name.split(' ');
  if (name === typed) return 6;
  if (name.startsWith(typed)) return 5;
  if (words.some((w) => w.startsWith(typed))) return 4;
  if (words.map((w) => w[0]).join('').startsWith(typed.replaceAll(' ', ''))) return 3;
  if (typed.split(' ').every((t) => words.some((w) => w.startsWith(t)))) return 3;
  return name.includes(typed) ? 2 : 0;
}

function everything(config: Config, startMenu: StartApp[]): Hit[] {
  const here = dockInUse(config);
  const on = (items: Item[], where: string): Hit[] => items.flatMap((item) =>
    item.kind === 'app' ? [{ name: item.name, where, item }] : (item.items ?? []).map((inside) => ({ name: inside.name, where: `${where}, ${item.name}`, item: inside })));
  return [
    ...on(config.items, 'On the dock'),
    ...docksOf(config).filter((d) => d.id !== here.id).flatMap((d) => on(d.items ?? [], d.name)),
    ...startMenu.map((app) => ({ name: app.name, where: 'Start menu', app })),
  ];
}

/** The best ones first. An app that is in several places is listed once, where it is quickest to reach. */
export function find(text: string, config: Config, startMenu: StartApp[], most = 7): Hit[] {
  const typed = simple(text);
  if (!typed) return [];
  const seen = new Set<string>();
  return everything(config, startMenu)
    .map((hit) => ({ hit, name: simple(hit.name), rank: 0 }))
    .filter(({ name }) => !seen.has(name) && seen.add(name))
    .map((h) => ({ ...h, rank: fit(h.name, typed) && fit(h.name, typed) + (h.hit.item ? 0.5 : 0) }))
    .filter(({ rank }) => rank > 0)
    .sort((a, b) => b.rank - a.rank || a.name.length - b.name.length || a.name.localeCompare(b.name))
    .slice(0, most).map(({ hit }) => hit);
}
