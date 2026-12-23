// Stands in for the program when the pages run in a normal browser ("npm run dev"). Changes last until a reload, and
// the dock and Style Studio see each other's when both are open.
import type { Config, Item } from '../model/config';
import type { Calls, Events, Host, LibraryIcon } from './host';

const get = async <T,>(url: string): Promise<T> => (await fetch(url)).json();

const [config, themes] = await Promise.all([get<Config>('/dev/config'), get<Record<string, unknown>[]>('/dev/themes')]);
const query = new URLSearchParams(location.search);
if (query.has('theme')) config.theme = query.get('theme')!;
if (query.has('hover')) config.hover = query.get('hover') as Config['hover'];
if (query.has('edge')) config.edge = query.get('edge') as Config['edge'];
if (query.has('info')) config.showSystemInfo = true;
if (query.has('folders')) {
  // Turn a few of the apps into folders, to have something to look at.
  const take = (ids: number[]) => ids.map((i) => config.items[i]);
  const folder = (name: string, ids: number[]): Item => ({ id: name.toLowerCase(), kind: 'folder', name, items: take(ids) });
  const used = new Set([4, 5, 7, 8, 9, 10, 11, 13, 14, 15]);
  config.items = [
    ...config.items.filter((_, i) => !used.has(i)).slice(0, 5),
    folder('Chat', [4, 5]), folder('Creative', [7, 8, 9]), folder('Development', [10, 11, 13, 14, 15]),
    ...config.items.filter((_, i) => !used.has(i)).slice(5),
  ];
}

// The dock's window lies over the wallpaper; here the page has to paint it itself.
if (!location.pathname.includes('studio')) document.documentElement.style.background = `url(wallpaper) center ${config.edge === 'top' ? 'top' : 'bottom'}`;

const listeners = new Map<string, ((data: never) => void)[]>();
const other = new BroadcastChannel('w0rmerdock');
const emit = (event: string, data: unknown) => listeners.get(event)?.forEach((l) => l(data as never));
const tell = (event: string, data: unknown, everyone = false) => { other.postMessage({ event, data }); if (everyone) emit(event, data); };
other.onmessage = ({ data }) => {
  if (data.event === 'config') Object.assign(config, data.data);
  if (data.event === 'themes') themes.splice(0, themes.length, ...data.data);
  emit(data.event, data.data);
};

const freeId = (name: string) => {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  let id = slug;
  for (let n = 2; themes.some((t) => t.id === id); n++) id = `${slug}-${n}`;
  return id;
};

const answers: { [M in keyof Calls]?: (args: Exclude<Calls[M][0], void>) => Calls[M][1] | Promise<Calls[M][1]> } = {
  'init': () => ({
    config, themes: themes as never, missing: config.items.filter((i) => /Cursor|Warp|GunzL/.test(i.name)).map((i) => i.id),
    hotkeysTaken: [], autostart: false, paused: false,
  }),
  'config.save': ({ patch }) => { Object.assign(config, patch); tell('config', { ...config }); },
  'item.open': ({ id }) => (/Cursor|Warp/.test(JSON.stringify(config.items.find((i) => i.id === id)?.name)) ? "It can't be found any more." : undefined),
  'icon.use': ({ path }) => ({ file: `library ${path}`, shape: 'free', pixels: 256 }), // the dev server knows this name
  'library.list': () => get<LibraryIcon[]>('/dev/library'),
  'theme.preview': ({ theme }) => tell('preview', theme),
  'theme.save': ({ theme }) => {
    const at = themes.findIndex((t) => t.id === theme.id && !t.builtIn);
    const id = at >= 0 ? theme.id! : freeId(theme.name!);
    themes.splice(at >= 0 ? at : themes.length, 1, { ...theme, id });
    tell('themes', [...themes], true);
    return id;
  },
  'theme.copy': ({ id, name }) => {
    const copy = freeId(name);
    themes.push({ ...themes.find((t) => t.id === id), id: copy, name, builtIn: undefined });
    tell('themes', [...themes], true);
    return copy;
  },
  'theme.delete': ({ id }) => { themes.splice(themes.findIndex((t) => t.id === id), 1); tell('themes', [...themes], true); },
  'wallpaper.get': () => 'wallpaper',
  'app.autostart': ({ on }) => tell('state', { autostart: on }, true),
  'studio.open': () => void window.open('studio.html'),
};

const calls: [method: string, args: unknown][] = [];

export const mock: Host = {
  call: async (method, ...[args]) => {
    calls.push([method, args]);
    if (method === 'dock.areas') Object.assign(window, { areas: args });
    return (answers[method] as ((args: unknown) => never) | undefined)?.(args) as never;
  },
  on: (event, listener) => void listeners.set(event, [...(listeners.get(event) ?? []), listener as never]),
};

// For the tests in tests/Ui.E2E, which play the part of Windows and look at what the page asked for.
Object.assign(window, {
  hostCalls: calls,
  hostAnswers: answers,
  hostConfig: config,
  hostThemes: themes,
  emitHost: (event: keyof Events, data: unknown) => emit(event, event === 'config' ? Object.assign(config, data) && { ...config } : data),
});
