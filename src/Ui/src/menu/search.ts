import type { LibraryIcon } from '../bridge/host';

export interface IconGroup { title: string; icons: LibraryIcon[] }

export const simple = (text: string) => text.toLowerCase().replaceAll(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Words worth looking for in an app's name: "Visual Studio Code" gives visual, studio and code. */
const wordsOf = (name: string) => simple(name).split(' ').filter((w) => w.length > 2);

/** Icons whose name or folder has all the words typed. With nothing typed, those that fit the app come first. */
export function search(library: LibraryIcon[], text: string, appName: string): IconGroup[] {
  const typed = simple(text).split(' ').filter(Boolean);
  const found = typed.length
    ? library.filter((icon) => { const where = simple(`${icon.name} ${icon.group}`); return typed.every((w) => where.includes(w)); })
    : library;

  const groups = new Map<string, LibraryIcon[]>();
  for (const icon of found) groups.set(icon.group, [...(groups.get(icon.group) ?? []), icon]);
  const list = [...groups].map(([group, icons]) => ({ title: group || 'Icons', icons }));
  if (typed.length) return list;

  const words = wordsOf(appName);
  const fitting = library
    .map((icon) => ({ icon, hits: words.filter((w) => simple(icon.name).split(' ').some((part) => part.startsWith(w))).length }))
    .filter((f) => f.hits > 0).sort((a, b) => b.hits - a.hits).slice(0, 16).map((f) => f.icon);
  return fitting.length ? [{ title: `For ${appName}`, icons: fitting }, ...list] : list;
}
