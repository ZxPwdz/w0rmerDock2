// The page's half of the conversation with the C# program. The other half is src/Host/WebBridge.cs and DockApp.cs.
import type { Config, IconShape, Item } from '../model/config';
import type { Theme } from '../theme/theme';

export interface Snapshot {
  config: Config;
  themes: Partial<Theme>[];
  missing: string[];
  hotkeysTaken: string[];
  autostart: boolean;
  paused: boolean;
  /** Ids of the apps that have a window open. */
  running: string[];
  /** Ids of those that are a Windows folder. */
  folders: string[];
  /** Whether Windows writes 14:05 rather than 2:05 PM. */
  hours24: boolean;
  notice?: string;
}

export interface Icon { file: string; shape: IconShape; pixels: number }
export interface LibraryIcon { path: string; name: string; group: string }
export interface SystemReading { cpu: number; gpu?: number; memory: number; memoryUsed: number; memoryTotal: number; driveFree: number }
export interface StartApp { name: string; target: string }
export interface LiveFile { name: string; folder: boolean; changed: string }

/** Everything the program can be asked: arguments, then the answer. */
export interface Calls {
  'init': [void, Snapshot];
  'config.save': [{ patch: Partial<Config> }, void];
  /** Opens an app, or brings it to the front if it is open already. "another" always opens it. */
  'item.open': [{ id: string; admin?: boolean; another?: boolean }, string | undefined];
  'item.reveal': [{ id: string }, void];
  'pick.apps': [void, Item[]];
  'pick.folder': [void, Item | undefined];
  /** What is in the Start menu: the ordinary programs or, a second later, those from the Store. The other two only take what was listed. */
  'apps.list': [{ store: boolean }, StartApp[]];
  'apps.open': [StartApp & { admin?: boolean }, string | undefined];
  'apps.add': [StartApp, Item | undefined];
  /** What is in the Windows folder behind an icon. From then on it is watched, until "live.close". */
  'live.list': [{ id: string }, { files: LiveFile[]; more: number } | undefined];
  'live.close': [void, void];
  'live.open': [{ name: string }, string | undefined];
  'live.reveal': [{ name: string }, void];
  'live.add': [{ name: string }, Item | undefined];
  'icon.pick': [void, Icon | undefined];
  'icon.use': [{ path: string }, Icon | undefined];
  'icon.original': [{ target?: string }, Icon | undefined];
  'hotkeys.pause': [{ on: boolean }, void];
  'library.list': [void, LibraryIcon[]];
  'library.addFolder': [void, boolean];
  'theme.preview': [{ theme: Theme | null }, void];
  'theme.save': [{ theme: Partial<Theme> }, string];
  /** A copy under another name, pictures included. Answers with its id. */
  'theme.copy': [{ id: string; name: string }, string];
  'theme.delete': [{ id: string }, void];
  'theme.export': [{ id: string }, boolean];
  'theme.import': [void, string | undefined];
  'theme.picture': [{ id: string }, { file: string; accent: string; accent2: string } | undefined];
  'wallpaper.get': [void, string | undefined];
  'studio.open': [void, void];
  'app.autostart': [{ on: boolean }, void];
  'app.importV1': [void, boolean];
  'app.openData': [void, void];
  'app.taskManager': [void, string | undefined];
  'app.quit': [void, void];
  'dock.areas': [{ rects: number[][]; bar?: number[] }, void];
  'dock.raise': [{ on: boolean }, void];
  'dock.keyboard': [{ on: boolean }, void];
  /** The dock has slid away, and nothing on it needs to be kept up to date. */
  'dock.away': [{ on: boolean }, void];
}

/** Everything the program reports on its own. */
export interface Events {
  config: Config;
  themes: Partial<Theme>[];
  preview: Theme | null | undefined;
  state: Partial<Pick<Snapshot, 'missing' | 'hotkeysTaken' | 'autostart' | 'paused' | 'running' | 'folders'>>;
  wallpaper: string | undefined;
  system: SystemReading | undefined;
  drag: { phase: 'enter' | 'over' | 'leave' | 'drop'; x: number; y: number };
  drop: { x: number; y: number; items: Item[] };
  dismiss: 'key' | 'click';
  command: 'addApp' | 'newFolder' | 'search';
  /** The id of the dock to switch to. */
  useDock: string;
  /** Something came or went in the Windows folder that is open. */
  live: undefined;
  toast: string | undefined;
}

export interface Host {
  call<M extends keyof Calls>(method: M, ...args: Calls[M][0] extends void ? [] : [Calls[M][0]]): Promise<Calls[M][1]>;
  on<E extends keyof Events>(event: E, listener: (data: Events[E]) => void): void;
}

interface WebView {
  postMessage(message: unknown): void;
  addEventListener(type: 'message', listener: (e: MessageEvent) => void): void;
}

function connect(webview: WebView): Host {
  let next = 1;
  const waiting = new Map<number, { resolve: (v: never) => void; reject: (e: Error) => void }>();
  const listeners = new Map<string, ((data: never) => void)[]>();

  webview.addEventListener('message', ({ data }) => {
    if (data.event) {
      for (const listener of listeners.get(data.event) ?? []) listener(data.data as never);
      return;
    }
    const call = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.error) call?.reject(new Error(data.error));
    else call?.resolve(data.result as never);
  });

  return {
    call: (method, ...[args]) => new Promise((resolve, reject) => {
      const id = next++;
      waiting.set(id, { resolve, reject });
      webview.postMessage({ id, method, args });
    }),
    on: (event, listener) => void listeners.set(event, [...(listeners.get(event) ?? []), listener]),
  };
}

const webview = (window as { chrome?: { webview?: WebView } }).chrome?.webview;

export const host: Host = webview ? connect(webview)
  : import.meta.env.DEV ? (await import('./mock')).mock
  : (() => { throw new Error('This page only works inside w0rmerDock.'); })();
