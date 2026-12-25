// Stands in for the program when the pages run in a normal browser ("npm run dev"). Changes last until a reload, and
// the dock and Style Studio see each other's when both are open.
import type { Config } from '../model/config';
import type { Calls, Events, Host, LibraryIcon } from './host';
import { createNotes, examples } from './mockNotes';
import { createOpen, openExamples } from './mockOpen';

const get = async <T,>(url: string): Promise<T> => (await fetch(url)).json();

const query = new URLSearchParams(location.search);
// "?plain" is a new dock, whatever the real one on this computer looks like by now. The tests count on that.
const from = query.has('plain') ? '?plain' : '';
const [config, themes] = await Promise.all([get<Config>(`/dev/config${from}`), get<Record<string, unknown>[]>(`/dev/themes${from}`)]);
config.hoverLight ??= 'look';
config.animations ??= 1;
config.autoHide ??= false;
config.showRunning ??= true;
config.divider ??= 'look';
config.open ??= { apps: [], others: false };
config.top ??= { on: false, theme: '', autoHide: false, narrow: false, apps: [], others: true };
config.searchHotkey ??= 'Ctrl+Alt+D';
config.notesHotkey ??= 'Ctrl+Alt+N';
config.desk ??= [];
config.deskLocked ??= false;
if (query.has('theme')) config.theme = query.get('theme')!;
if (query.has('hover')) config.hover = query.get('hover') as Config['hover'];
if (query.has('edge')) config.edge = query.get('edge') as Config['edge'];
if (query.has('animations')) config.animations = Number(query.get('animations'));
if (query.has('info')) config.showSystemInfo = true;

const page = /(\w+)\.html$/.exec(location.pathname)?.[1] ?? 'index';

/** The part of the wallpaper that lies behind the window: the dock's is at its edge, that of the bar at the top always at the upper one. The program cuts it out in the same way. */
async function wallpaperBehind(): Promise<string | undefined> {
  const image = new Image();
  image.src = 'wallpaper';
  if (!(await image.decode().then(() => true, () => false))) return undefined;
  const { width, height } = page === 'studio' ? { width: 1920, height: 680 } : { width: innerWidth, height: innerHeight };
  const scale = Math.max(1, width / image.naturalWidth, height / image.naturalHeight);
  const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
  const cut = new OffscreenCanvas(width, height);
  cut.getContext('2d')!.drawImage(image, (width - w) / 2, page === 'desk' ? (height - h) / 2 : page === 'top' || config.edge === 'top' ? 0 : height - h, w, h);
  return URL.createObjectURL(await cut.convertToBlob());
}

// Most of the windows are see-through; here the page has to paint what is behind them.
const wallpaper = page === 'notes' ? undefined : await wallpaperBehind();
if (['index', 'desk', 'top'].includes(page)) document.documentElement.style.background = wallpaper ? `url(${wallpaper})` : '#23262d';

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

const notes = createNotes(query.has('plain') ? {} : examples, () => queueMicrotask(() => emit('notes', undefined)));
const open = createOpen(query.has('open') ? openExamples() : [], (now) => tell('open', now, true));

const answers: { [M in keyof Calls]?: (args: Exclude<Calls[M][0], void>) => Calls[M][1] | Promise<Calls[M][1]> } = {
  'init': () => ({
    config, themes: themes as never, missing: [], hotkeysTaken: [], autostart: false, paused: false,
    running: [], open: open.now(), folders: [], hours24: true, notice: query.get('notice') ?? undefined,
  }),
  'config.save': ({ patch }) => { Object.assign(config, patch); tell('config', { ...config }); },
  'icon.use': ({ path }) => ({ file: `library ${path}`, shape: 'free', pixels: 256 }), // the dev server knows this name
  'library.list': () => get<LibraryIcon[]>('/dev/library'),
  'apps.list': ({ store }) => (store ? ['Calculator', 'Paint 3D'] : ['Character Map', 'Media Player', 'Paint', 'Snipping Tool', 'WordPad']).map((name) => ({ name, target: `C:\\Start\\${name}.lnk` })),
  'apps.add': ({ name, target }) => ({ id: name.toLowerCase(), kind: 'app', name, target }),
  'live.list': () => ({ files: ['Holiday.jpg', 'Invoice.pdf', 'Setup.exe', 'Pictures'].map((name, i) => ({ name, folder: name === 'Pictures', changed: `2026-01-0${9 - i}T12:00:00Z` })), more: 0 }),
  'live.add': ({ name }) => ({ id: name.toLowerCase(), kind: 'app', name, target: `C:\\Downloads\\${name}` }),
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
    themes.push({ ...themes.find((t) => t.id === id), id: copy, name, builtIn: undefined, group: undefined });
    tell('themes', [...themes], true);
    return copy;
  },
  'theme.delete': ({ id }) => { themes.splice(themes.findIndex((t) => t.id === id), 1); tell('themes', [...themes], true); },
  'wallpaper.get': () => wallpaper,
  'app.autostart': ({ on }) => tell('state', { autostart: on }, true),
  'studio.open': () => void window.open('studio.html'),
  ...notes.answers,
  ...open.answers,
};

const calls: [method: string, args: unknown][] = [];

export const mock: Host = {
  call: async (method, ...[args]) => {
    calls.push([method, args]);
    if (method === 'dock.areas' || method === 'desk.areas') Object.assign(window, { areas: args });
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
  hostNotes: notes,
  emitHost: (event: keyof Events, data: unknown) => emit(event, event === 'config' ? Object.assign(config, data) && { ...config } : data),
});
