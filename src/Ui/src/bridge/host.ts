// The page's half of the conversation with the C# program. The other half is src/Host/WebBridge.cs and DockApp.cs.
import type { Config, IconShape, Item } from '../model/config';
import type { Theme } from '../theme/theme';

/** A window, as the taskbar would show it. */
export interface OpenWindow {
  id: number;
  title: string;
  /** The one in use. */
  front?: boolean;
  /** Minimised. */
  away?: boolean;
  /** Something has happened in it that wants to be seen. */
  calls?: boolean;
}
/** A program with at least one window. */
export interface OpenApp {
  /** The name of its program file, such as "brave.exe", or the id of an app from the Store. It is the same tomorrow. */
  id: string;
  name: string;
  /** The address of its icon. */
  picture: string;
  /** In the order in which they were opened. */
  windows: OpenWindow[];
  /** The ids of the icons on the docks that stand for it, those in folders included. */
  items: string[];
}

export interface Snapshot {
  config: Config;
  themes: Partial<Theme>[];
  missing: string[];
  hotkeysTaken: string[];
  autostart: boolean;
  paused: boolean;
  /** Ids of the apps that have a window open. */
  running: string[];
  /** What is open, in the order in which it was opened. Kept up to date only while something shows it, see "open.list". */
  open: OpenApp[];
  /** Ids of those that are a Windows folder. */
  folders: string[];
  /** Whether Windows writes 14:05 rather than 2:05 PM. */
  hours24: boolean;
  notice?: string;
}

export interface Icon { file: string; shape: IconShape; pixels: number }
export interface LibraryIcon { path: string; name: string; group: string }
export interface SystemReading {
  cpu: number;
  gpu?: number;
  memory: number;
  memoryUsed: number;
  memoryTotal: number;
  driveFree: number;
  /** Bytes a second, and only while a panel shows them. */
  down?: number;
  up?: number;
  /** Only while a panel shows them. "name" is "C:", and the label may be empty. */
  drives?: { name: string; label: string; free: number; total: number }[];
}
export interface StartApp { name: string; target: string }
export interface LiveFile { name: string; folder: boolean; changed: string }

/** The id of a note is where it lies in the notes folder, such as "Work/Ideas.md". "start" is how it begins. */
export interface Note { id: string; name: string; folder: string; changed: string; start: string }
export interface NoteLibrary { notes: Note[]; folders: string[]; deleted: Note[] }
/** Where notes went: their old ids, each with its new one. */
export type Moved = Record<string, string>;
/** What the notes window looked like when it was closed. The program only keeps this. */
export interface NotesMemory { tabs: string[]; active: string | null; pinned: string[]; sort: 'changed' | 'name' }
export interface WindowState { maximized: boolean; onTop: boolean }

/** Everything the program can be asked: arguments, then the answer. */
export interface Calls {
  'init': [void, Snapshot];
  'config.save': [{ patch: Partial<Config> }, void];
  /** Opens an app, or brings it to the front if it is open already. "another" always opens it. */
  'item.open': [{ id: string; admin?: boolean; another?: boolean }, string | undefined];
  'item.reveal': [{ id: string }, void];
  /** Everything that is open at this moment, whether or not anything shows it. */
  'open.list': [void, OpenApp[]];
  /** Does what the taskbar does: brings a window to the front, or puts it away if it is there already. */
  'open.show': [{ window: number }, void];
  /** Asks windows to close, as their own X does. The answer is what went wrong. */
  'open.close': [{ windows: number[] }, string | undefined];
  /** Starts the program once more. */
  'open.another': [{ app: string }, string | undefined];
  /** An icon that stands for the program, to keep on the dock. */
  'open.keep': [{ app: string }, Item | undefined];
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
  /** Opens the notes as they were left, or a certain note, or an empty one with the id "new". */
  'notes.open': [{ id?: string }, void];
  'notes.list': [void, NoteLibrary];
  'notes.read': [{ id: string }, { text: string; changed: string } | undefined];
  'notes.search': [{ text: string }, { id: string; found: string }[]];
  /** "known" is when the note was last changed as far as the page knows. If somebody else changed it since, that version is kept as well. */
  'notes.write': [{ id: string; text: string; known?: string }, string];
  'notes.create': [{ folder: string; name: string; text: string }, Note];
  'notes.rename': [{ id: string; name: string }, Moved];
  'notes.move': [{ id: string; folder: string }, Moved];
  'notes.delete': [{ id: string }, Moved];
  'notes.restore': [{ id: string }, Moved];
  'notes.emptyTrash': [void, void];
  'notes.addFolder': [{ name: string }, string];
  'notes.renameFolder': [{ folder: string; name: string }, Moved];
  /** The notes in it stay, without a folder. */
  'notes.removeFolder': [{ folder: string }, Moved];
  'notes.picture': [{ data: string; type: string }, string];
  'notes.reveal': [{ id?: string }, void];
  'notes.memory': [void, { page?: NotesMemory; window: WindowState }];
  'notes.remember': [{ page: NotesMemory }, void];
  'link.open': [{ url: string }, boolean];
  /** The window the page is in, for the notes: they draw their own title bar. */
  'window.minimize': [void, void];
  'window.maximize': [void, void];
  'window.pin': [{ on: boolean }, void];
  /** The upper edge is being dragged. */
  'window.size': [void, void];
  'window.close': [void, void];
  /** The answer to "leaving": everything is saved, and the window may go. */
  'window.saved': [void, void];
  /** The other answer to it: something could not be saved, so the window stays. */
  'window.stay': [void, void];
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
  /** For the panels on the desktop: all that is drawn, shadows and menus included, and the panels alone, which decide whether anybody can see them. */
  'desk.areas': [{ rects: number[][]; panels: number[][] }, void];
  /** A menu is open there, and has to be in front even if another window lies over this spot. Null once it is closed. */
  'desk.menu': [{ at: number[] | null }, void];
}

/** Everything the program reports on its own. */
export interface Events {
  config: Config;
  themes: Partial<Theme>[];
  preview: Theme | null | undefined;
  state: Partial<Pick<Snapshot, 'missing' | 'hotkeysTaken' | 'autostart' | 'paused' | 'running' | 'folders'>>;
  /** Something was opened or closed, came to the front or has another title. Only while something shows it. */
  open: OpenApp[];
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
  /** Something in the notes folder is not as it was. */
  notes: undefined;
  /** For the notes window: a note to open, or "new". */
  showNote: string;
  window: WindowState;
  /** The window is about to close. */
  leaving: undefined;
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
