// What the notes window knows and does: the library, the open notes, and how what is written gets to the disk.
import { host, type Moved, type NoteLibrary, type NotesMemory, type WindowState } from '../bridge/host';
import { createStore } from '../model/createStore';

export interface Tab {
  key: string;
  /** Where its file is. A new note has none until there is something to keep. */
  id: string | null;
  name: string;
  /** Somebody chose the name. Until then a new note is called after its first line. */
  named: boolean;
  folder: string;
  /** The text is there, and the editor can show it. */
  ready: boolean;
  state: 'saved' | 'typing' | 'failed';
}

export interface Toast { text: string; label?: string; act?: () => void }

interface State {
  library: NoteLibrary;
  tabs: Tab[];
  /** The note in front, or null for the library. */
  active: string | null;
  pinned: string[];
  sort: NotesMemory['sort'];
  window: WindowState;
  toast: Toast | null;
}

export const { get, set, use } = createStore<State>({
  library: { notes: [], folders: [], deleted: [] }, tabs: [], active: null, pinned: [], sort: 'changed', window: { maximized: false, onTop: false }, toast: null,
});

/** The part of an open note that is not for the eye: its text as the file has it, and the editor it is changed in. */
interface Sheet {
  text: string;
  changed?: string;
  dirty: boolean;
  timer: number;
  editor?: Editor;
}
export interface Editor {
  read: () => string;
  /** Somebody else changed the file. */
  show: (text: string) => void;
  /** The first line, which gives a new note its name, is still being written. */
  onFirstLine: () => boolean;
}
const sheets = new Map<string, Sheet>();

const SOON = 400, AGAIN = 5000;
const tabOf = (key: string | null) => get().tabs.find((t) => t.key === key);
const change = (key: string, to: Partial<Tab>) => set({ tabs: get().tabs.map((t) => (t.key === key ? { ...t, ...to } : t)) });
const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));
export const say = (text: string, label?: string, act?: () => void) => set({ toast: { text, label, act } });

let last: Promise<unknown> = Promise.resolve();
/** Everything that touches a file waits for what was asked before it, so a note is never moved while it is being saved. */
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const run = last.then(job, job);
  last = run.catch(() => {});
  return run;
}
export const attempt = <T,>(what: string, job: () => Promise<T>) => inTurn(job).catch((e) => { say(`${what}: ${reason(e)}`); return undefined; });

// ---- names --------------------------------------------------------------------------------------------------------------

/** What a note is called that nobody has named: its first line, without the signs of Markdown. */
export function nameFrom(text: string): string {
  const line = text.split('\n').map((l) => l.trim()).find((l) => l && !/^(```|~~~|---|\*\*\*|\|?[\s:|-]+$)/.test(l)) ?? '';
  const words = line.replace(/^([#>\s]|[-*+]\s|\d+[.)]\s|\[[ xX]\]\s)+/, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`~|\\]/g, ' ').replace(/\s+/g, ' ').trim();
  return (words.length <= 48 ? words : words.slice(0, 48).replace(/\s\S*$/, '')).toWellFormed();
}

/** Files went somewhere else, and everything that knew their old place has to follow. */
function follow(moved: Moved | undefined) {
  if (!moved || !Object.keys(moved).length) return;
  const { tabs, pinned } = get();
  set({
    pinned: pinned.map((id) => moved[id] ?? id),
    tabs: tabs.map((t) => {
      const id = t.id && moved[t.id];
      return id ? { ...t, id, name: id.split('/').at(-1)!.replace(/\.md$/i, ''), folder: id.split('/').slice(0, -1).join('/') } : t;
    }),
  });
  remember();
}

// ---- saving -------------------------------------------------------------------------------------------------------------

/** The editor says that something was typed. */
export function touched(key: string) {
  const sheet = sheets.get(key);
  if (!sheet) return;
  sheet.dirty = true;
  if (tabOf(key)?.state !== 'typing') change(key, { state: 'typing' });
  clearTimeout(sheet.timer);
  sheet.timer = window.setTimeout(() => void save(key), SOON);
}

/** @param leaving The note is put away, so its first line is finished in any case. */
async function write(key: string, leaving = false) {
  const sheet = sheets.get(key), tab = tabOf(key);
  if (!sheet || !tab) return;
  clearTimeout(sheet.timer);
  const text = (sheet.editor?.read() ?? sheet.text).toWellFormed(); // half an emoji can't be sent
  try {
    if (sheet.dirty) {
      sheet.dirty = false;
      if (tab.id) {
        if (text !== sheet.text) sheet.changed = await host.call('notes.write', { id: tab.id, text, known: sheet.changed });
      } else if (text.trim() || tab.named) {
        const note = await host.call('notes.create', { folder: tab.folder, name: tab.name || nameFrom(text), text });
        sheet.changed = note.changed;
        change(key, { id: note.id, name: note.name });
        remember();
      }
      sheet.text = text;
    }
    const now = tabOf(key), name = nameFrom(text);
    if (now?.id && !now.named && name && name !== now.name && (leaving || !sheet.editor?.onFirstLine())) follow(await host.call('notes.rename', { id: now.id, name }));
    if (!sheet.dirty && tabOf(key)?.state !== 'saved') change(key, { state: 'saved' });
  } catch (e) {
    sheet.dirty = true;
    change(key, { state: 'failed' });
    say(`“${tab.name || 'This note'}” could not be saved yet: ${reason(e)}`);
    sheet.timer = window.setTimeout(() => void save(key), AGAIN);
  }
}
export const save = (key: string, leaving = false) => inTurn(() => write(key, leaving));

/** @returns Whether everything is on the disk now. */
export async function saveAll(): Promise<boolean> {
  await inTurn(async () => { await Promise.all([...sheets.keys()].map((key) => write(key, true))); });
  return ![...sheets.values()].some((s) => s.dirty);
}

let remembering = 0;
function rememberNow() {
  clearTimeout(remembering);
  const { tabs, active, pinned, sort } = get();
  return host.call('notes.remember', { page: { tabs: tabs.flatMap((t) => t.id ?? []), active: tabOf(active)?.id ?? null, pinned, sort } });
}
export function remember() {
  clearTimeout(remembering);
  remembering = window.setTimeout(() => void rememberNow(), 300);
}

// ---- open notes -----------------------------------------------------------------------------------------------------------

let next = 1;
const newTab = (tab: Partial<Tab>): Tab => ({ key: `tab${next++}`, id: null, name: '', named: false, folder: '', ready: false, state: 'saved', ...tab });

export const attach = (key: string, editor: Editor | undefined) => { const sheet = sheets.get(key); if (sheet) sheet.editor = editor; };
export const textOf = (key: string) => sheets.get(key)?.text ?? '';

/** Shows a note that is open already, or the library. */
export async function show(key: string | null) {
  const before = get().active;
  if (before && before !== key) void save(before, true);
  set({ active: key });
  remember();
  const tab = tabOf(key);
  if (!tab || tab.ready) return;
  const read = await attempt('This note could not be opened', () => host.call('notes.read', { id: tab.id! }));
  if (!read) return close(tab.key);
  if (!sheets.has(tab.key)) sheets.set(tab.key, { text: read.text, changed: read.changed, dirty: false, timer: 0 });
  change(tab.key, { ready: true });
}

export function openNote(id: string) {
  const there = get().tabs.find((t) => t.id === id);
  if (there) return show(there.key);
  const note = get().library.notes.find((n) => n.id === id);
  const tab = newTab({ id, named: true, name: note?.name ?? id.split('/').at(-1)!.replace(/\.md$/i, ''), folder: note?.folder ?? id.split('/').slice(0, -1).join('/') });
  set({ tabs: [...get().tabs, tab] });
  return show(tab.key);
}

export function newNote(folder = '') {
  const tab = newTab({ folder, ready: true });
  sheets.set(tab.key, { text: '', dirty: false, timer: 0 });
  set({ tabs: [...get().tabs, tab] });
  void show(tab.key);
}

/** Puts a note away. It stays in the library. */
export async function close(key: string) {
  const { tabs, active } = get(), at = tabs.findIndex((t) => t.key === key);
  if (at < 0) return;
  if (sheets.has(key)) {
    await save(key, true);
    if (sheets.get(key)?.dirty) return; // it could not be saved, so it must stay
  }
  const rest = get().tabs.filter((t) => t.key !== key);
  sheets.delete(key);
  set({ tabs: rest });
  if (active === key) await show(rest[Math.min(at, rest.length - 1)]?.key ?? null);
  remember();
}

export function moveTab(key: string, to: number) {
  const { tabs } = get(), tab = tabOf(key)!, rest = tabs.filter((t) => t !== tab);
  set({ tabs: [...rest.slice(0, to), tab, ...rest.slice(to)] });
  remember();
}

/** The name in the field above the note. */
export async function nameTab(key: string, typed: string) {
  const tab = tabOf(key), name = typed.toWellFormed();
  if (!tab || name.trim() === (tab.named ? tab.name : '')) return;
  if (!name.trim()) return change(key, { named: false });
  change(key, { named: true, ...(!tab.id && { name: name.trim() }) });
  const sheet = sheets.get(key)!;
  sheet.dirty ||= !tab.id;
  await save(key);
  const id = tabOf(key)?.id;
  if (id && tab.id) follow(await attempt('It could not be renamed', () => host.call('notes.rename', { id, name })));
}

// ---- the library ----------------------------------------------------------------------------------------------------------

/** Moves something in the library. What is open and unsaved is saved first. */
const rearrange = (what: string, job: () => Promise<Moved>) => attempt(what, async () => {
  for (const key of sheets.keys()) if (sheets.get(key)!.dirty) await write(key);
  const moved = await job();
  follow(moved);
  await refresh();
  return moved;
});

export const renameNote = (id: string, name: string) => rearrange('It could not be renamed', () => host.call('notes.rename', { id, name: name.toWellFormed() }));
export const moveNote = (id: string, folder: string) => rearrange('It could not be moved', () => host.call('notes.move', { id, folder }));
export const restoreNote = (id: string) => rearrange('It could not be brought back', () => host.call('notes.restore', { id }));
export const renameFolder = (folder: string, name: string) => rearrange('It could not be renamed', () => host.call('notes.renameFolder', { folder, name }));
export const removeFolder = (folder: string) => rearrange('It could not be removed', () => host.call('notes.removeFolder', { folder }));
export const addFolder = (name: string) => attempt('It could not be made', async () => { const made = await host.call('notes.addFolder', { name }); await refresh(); return made; });
export const emptyTrash = () => attempt('It could not be emptied', async () => { await host.call('notes.emptyTrash'); await refresh(); });

export async function deleteNote(id: string) {
  const open = get().tabs.find((t) => t.id === id), name = get().library.notes.find((n) => n.id === id)?.name ?? 'the note';
  if (open) await close(open.key);
  const moved = await rearrange('It could not be deleted', () => host.call('notes.delete', { id })), gone = moved?.[id];
  if (gone) say(`Deleted “${name}”`, 'Undo', () => void restoreNote(gone).then((back) => { const now = back?.[gone]; if (open && now) void openNote(now); }));
}

export function togglePin(id: string) {
  const { pinned } = get();
  set({ pinned: pinned.includes(id) ? pinned.filter((p) => p !== id) : [...pinned, id] });
  remember();
}
export const sortBy = (sort: State['sort']) => { set({ sort }); remember(); };

export const search = (text: string) => inTurn(async () => {
  for (const key of sheets.keys()) if (sheets.get(key)!.dirty) await write(key);
  return host.call('notes.search', { text });
});

/** Looks at the folder again. Open notes that somebody else changed show what they say now, unless something is being typed in them. */
async function refresh() {
  const library = await host.call('notes.list');
  set({ library });
  for (const tab of get().tabs) {
    const sheet = sheets.get(tab.key), note = library.notes.find((n) => n.id === tab.id);
    if (!tab.id || !sheet) continue;
    if (!note) {
      change(tab.key, { id: null, named: true });
      say(`The file of “${tab.name}” is gone. It is still open here, and typing saves it again.`);
    } else if (note.changed !== sheet.changed && !sheet.dirty) {
      const read = await host.call('notes.read', { id: tab.id });
      if (!read || sheet.dirty) continue;
      sheet.changed = read.changed;
      if (read.text !== sheet.text) sheet.editor?.show((sheet.text = read.text));
    }
  }
}

export async function startNotes() {
  const [{ page, window: state }, library] = await Promise.all([host.call('notes.memory'), host.call('notes.list')]);
  const tabs = (page?.tabs ?? []).flatMap((id) => { const note = library.notes.find((n) => n.id === id); return note ? [newTab({ id, named: true, name: note.name, folder: note.folder })] : []; });
  set({ library, tabs, window: state, pinned: page?.pinned ?? [], sort: page?.sort ?? 'changed' });
  const wanted = decodeURIComponent(location.hash.slice(1));
  const open = (what: string) => (what === 'new' ? newNote() : void openNote(what));
  if (wanted) open(wanted);
  else await show(tabs.find((t) => t.id === page?.active)?.key ?? null);
  host.on('notes', () => void attempt('The notes could not be read', refresh));
  host.on('showNote', open);
  host.on('window', (state) => set({ window: state }));
  host.on('leaving', async () => {
    const all = await saveAll();
    await rememberNow();
    void host.call(all ? 'window.saved' : 'window.stay');
  });
}
