// What the notes window knows and does: the library, the open notes, and how what is written gets to the disk.
import { host, type Moved, type Note, type NoteLibrary, type NotesMemory, type WindowState } from '../bridge/host';
import { createStore } from '../model/createStore';

export interface Tab {
  key: string;
  /** Where its file is, and what that is called. A new note has none until there is something to keep. */
  id: string | null;
  /** What it is called here. The file follows with the next save. */
  name: string;
  /** Somebody chose the name. Until then a new note is called after its first line. */
  named: boolean;
  folder: string;
  /** The text is there, and the editor can show it. */
  ready: boolean;
  /** Why the text can't be shown at the moment. */
  trouble?: string;
  /** Somebody else deleted the file. Whatever is saved next makes it anew. */
  gone?: boolean;
  /** It was put away, and is only here until all of it is on the disk. */
  closing?: boolean;
  /** What was searched for when it was opened. */
  sought?: string;
  state: 'saved' | 'typing' | 'failed';
}

/** "about" is the note that could not be saved: once it is, the message has no point any more. One that "stays" waits for an answer. */
export interface Toast { text: string; label?: string; act?: () => void; about?: string; stays?: boolean }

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

/** The part of an open note that is not for the eye. */
interface Sheet {
  /** What the file says, and when it was last changed, as far as is known here. */
  text: string;
  changed?: string;
  /** Something was typed that the file doesn't have yet, the first of it at "since". */
  dirty: boolean;
  since: number;
  /** What was typed is on its way to the disk, and may still not get there. */
  saving?: boolean;
  timer: number;
  editor?: Editor;
  /** What was typed in an editor that is no longer there. */
  draft?: string;
  /** It was made in this window. */
  own?: boolean;
  /** The first line the file was to be called after. It may be called a little differently, as not everything can be in a name. */
  asked?: string;
  /** Why it could not be saved, if that was said already. */
  told?: string;
}
export interface Editor {
  read: () => string;
  /** Somebody else changed the file. */
  show: (text: string) => void;
  /** The first line, which gives a new note its name, is still being written. */
  onFirstLine: () => boolean;
}
const sheets = new Map<string, Sheet>();

/** Saved once nothing was typed for this long, or once this much time went by with never a pause, or again when it did not work. */
const SOON = 400, LATEST = 3000, AGAIN = 5000;
const TRASH = '.trash/';

const tabOf = (key: string | null) => get().tabs.find((t) => t.key === key);
const change = (key: string, to: Partial<Tab>) => set({ tabs: get().tabs.map((t) => (t.key === key ? { ...t, ...to } : t)) });
export const nameOf = (id: string) => id.split('/').at(-1)!.replace(/\.md$/i, '');
const folderOf = (id: string) => id.split('/').slice(0, -1).join('/');
const isIn = (folder: string, outer: string) => folder === outer || folder.startsWith(`${outer}/`);
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** Half an emoji, left when something is cut to a length, can't be sent to the program. */
const whole = (text: string) => text.replace(/\p{Cs}/gu, '');

/** What went wrong, in words that help. */
export function reason(e: unknown): string {
  const text = (e instanceof Error ? e.message : String(e)).replace(/^.* could not be saved: /, '');
  if (/used by another process/i.test(text)) return 'another program is using it';
  if (/not enough space/i.test(text)) return 'the drive is full';
  if (/could not find a part of the path/i.test(text)) return 'the folder with the notes can’t be reached';
  return text.replace(/\.$/, '');
}
export const say = (text: string, label?: string, act?: () => void, more?: Partial<Toast>) => set({ toast: { text, label, act, ...more } });

let last: Promise<unknown> = Promise.resolve();
/** Everything that touches a file waits for what was asked before it, so a note is never moved while it is being saved. */
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const run = last.then(job, job);
  last = run.catch(() => {});
  return run;
}
export const attempt = <T,>(what: string, job: () => Promise<T>) => inTurn(job).catch((e) => { say(`${what}: ${reason(e)}.`); return undefined; });

// ---- names --------------------------------------------------------------------------------------------------------------

/** The first line that says something, without the signs of Markdown. */
function firstLine(text: string): string {
  const line = text.slice(0, 4000).split('\n').map((l) => l.trim()).find((l) => l && !/^(```|~~~|---|\*\*\*|\|?[\s:|-]+$)/.test(l)) ?? '';
  return line.replace(/^([#>\s]|[-*+]\s|\d+[.)]\s|\[[ xX]\]\s)+/, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`~|\\]/g, ' ').replace(/\s+/g, ' ').trim();
}
/** What a note is called that nobody has named. */
export function nameFrom(text: string): string {
  const words = firstLine(text);
  return whole(words.length <= 48 ? words : words.slice(0, 49).replace(/\s\S*$/, '').slice(0, 48)).trim();
}

const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
/** How a note begins, for its card. A first line that only says its name once more is left out. */
export function beginning({ name, start }: Pick<Note, 'name' | 'start'>): string {
  const [, line, rest] = /^\s*?([^\n]*\S[^\n]*)\n?([^]*)$/.exec(start) ?? ['', '', ''];
  if (/^(\s*([-*+]\s|[>|<]|\d+[.)]\s|```|~~~)| {4}|\t)/.test(line) || !letters(name) || letters(firstLine(line)) !== letters(name)) return start;
  return rest.replace(/^ {0,3}(=+|-+)[ \t]*(\n|$)/, '').replace(/^(\s*\n)+/, '');
}

/** Notes that something is about to be done to. When one moves before that, this knows where it is. */
const held = new Set<{ id: string }>();

/** Files went somewhere else, and everything that knew their old place has to follow. */
function follow(moved: Moved) {
  if (!Object.keys(moved).length) return;
  const { tabs, pinned, library } = get(), now = (id: string) => moved[id] ?? id;
  for (const one of held) one.id = now(one.id);
  set({
    pinned: pinned.map(now),
    tabs: tabs.map((t) => {
      const id = t.id && moved[t.id];
      return id ? { ...t, id, folder: folderOf(id), name: t.name === nameOf(t.id!) ? nameOf(id) : t.name } : t; // or it has a new name that the file does not have yet
    }),
    library: {
      ...library,
      notes: library.notes.flatMap((n) => { const id = moved[n.id]; return !id ? [n] : id.startsWith(TRASH) ? [] : [{ ...n, id, name: nameOf(id), folder: folderOf(id) }]; }),
      deleted: library.deleted.filter((n) => !moved[n.id]),
    },
  });
  remember();
}

// ---- saving -------------------------------------------------------------------------------------------------------------

const textNow = (sheet: Sheet) => (sheet.editor?.read() ?? sheet.draft ?? sheet.text).toWellFormed();

/** The editor says that something was typed. */
export function touched(key: string) {
  const sheet = sheets.get(key), now = Date.now();
  if (!sheet) return;
  if (!sheet.dirty) sheet.since = now;
  sheet.dirty = true;
  if (tabOf(key)?.state === 'saved') change(key, { state: 'typing' });
  clearTimeout(sheet.timer);
  sheet.timer = window.setTimeout(() => void save(key), Math.max(0, Math.min(SOON, sheet.since + LATEST - now)));
}

/** @param leaving The note is put away, so its first line is finished in any case. */
async function write(key: string, leaving = false) {
  const sheet = sheets.get(key);
  if (!sheet || !tabOf(key)) return;
  clearTimeout(sheet.timer);
  if (sheet.dirty) {
    const { id, name, named, folder, gone, closing } = tabOf(key)!;
    try {
      const text = textNow(sheet);
      [sheet.dirty, sheet.saving] = [false, true]; // whatever is typed from here on is for the next time
      if (id) {
        if (gone || text !== sheet.text) sheet.changed = await host.call('notes.write', { id, text, known: sheet.changed });
        if (gone) change(key, { gone: undefined });
      } else if (text.trim() || named) {
        const asked = named ? name : nameFrom(text), note = await host.call('notes.create', { folder, name: asked, text });
        [sheet.asked, sheet.changed] = [asked, note.changed];
        change(key, { id: note.id, folder: note.folder, ...(tabOf(key)?.name === name && { name: note.name }) }); // it may have got a name while the file was made
        remember();
      }
      sheet.text = text;
      if (!sheet.dirty) sheet.draft = undefined; // or it holds what was typed while this was saved
      if (sheet.told && get().toast?.about === key) set({ toast: null });
      sheet.told = undefined;
    } catch (e) {
      const why = reason(e);
      [sheet.dirty, sheet.since] = [true, Date.now()];
      sheet.timer = window.setTimeout(() => void save(key), AGAIN);
      change(key, { state: 'failed' });
      if (sheet.told !== why && !closing) say(`“${name || 'This note'}” could not be saved yet: ${why}.`, undefined, undefined, { about: key });
      sheet.told = why;
      return;
    } finally {
      sheet.saving = false;
    }
  }
  if (!sheet.dirty && tabOf(key)?.state !== 'saved') change(key, { state: 'saved' });
  await rename(key, leaving);
}
export const save = (key: string, leaving = false) => inTurn(() => write(key, leaving));
const writeAll = async () => { for (const [key, sheet] of [...sheets]) if (sheet.dirty) await write(key); };

/** Calls the file what the note is called here: as somebody chose, or after its first line. */
async function rename(key: string, leaving: boolean) {
  const tab = tabOf(key), sheet = sheets.get(key);
  if (!tab?.id || !sheet || sheet.dirty) return;
  const file = nameOf(tab.id), wanted = tab.named ? tab.name : leaving || !sheet.editor?.onFirstLine() ? nameFrom(sheet.text) : '';
  if (!wanted || wanted === file || (!tab.named && wanted === sheet.asked)) return;
  try {
    const moved = await host.call('notes.rename', { id: tab.id, name: wanted });
    sheet.asked = wanted;
    follow(moved);
    const now = tabOf(key);
    if (now?.id && now.named && now.name === wanted) change(key, { name: nameOf(now.id) });
  } catch (e) {
    if (!tab.named) return; // nobody asked for it, and the next save tries again
    if (tabOf(key)?.name === wanted) change(key, { name: file });
    say(`“${file}” could not be renamed: ${reason(e)}.`);
  }
}

/** Its own file does not take what was written, so that goes into another one, which the tab shows from now on. */
async function saveCopy(key: string): Promise<string> {
  const sheet = sheets.get(key)!, tab = tabOf(key)!, text = textNow(sheet);
  [sheet.dirty, sheet.saving] = [false, true];
  try {
    const note = await host.call('notes.create', { folder: tab.folder, name: whole(`${(tab.name || nameFrom(text) || 'New note').slice(0, 66)} (not saved)`), text });
    if (!sheet.dirty) clearTimeout(sheet.timer);
    Object.assign(sheet, { text, changed: note.changed, told: undefined, ...(!sheet.dirty && { draft: undefined }) });
    change(key, { id: note.id, name: note.name, named: true, folder: note.folder, gone: undefined, state: sheet.dirty ? 'typing' : 'saved' });
    remember();
    return note.name;
  } catch (e) {
    sheet.dirty = true;
    throw e;
  } finally {
    sheet.saving = false;
  }
}

const unsaved = () => [...sheets.values()].some((s) => s.dirty);
async function saveAll() {
  for (let round = 0; round < 3 && (!round || unsaved()); round++) { // something may be typed while it is being saved
    await inTurn(async () => {
      for (const key of [...sheets.keys()]) {
        await write(key, true);
        if (tabOf(key)?.state === 'failed') await saveCopy(key).catch(() => {});
      }
    });
  }
}

let remembering = 0, started = false;
function rememberNow(): Promise<void> {
  clearTimeout(remembering);
  if (!started) return Promise.resolve();
  const { active, pinned, sort } = get(), tabs = get().tabs.flatMap((t) => (t.id && !t.closing && !t.id.startsWith(TRASH) ? t.id : []));
  return host.call('notes.remember', { page: { tabs, active: tabOf(active)?.id ?? null, pinned, sort } }).catch(() => {});
}
export function remember() {
  clearTimeout(remembering);
  remembering = window.setTimeout(() => void rememberNow(), 300);
}

// ---- open notes -----------------------------------------------------------------------------------------------------------

let next = 1;
const newTab = (tab: Partial<Tab>): Tab => ({ key: `tab${next++}`, id: null, name: '', named: false, folder: '', ready: false, state: 'saved', ...tab });

export function attach(key: string, editor: Editor | undefined) {
  const sheet = sheets.get(key);
  if (!sheet) return;
  if (!editor && (sheet.dirty || sheet.saving)) sheet.draft = textNow(sheet);
  sheet.editor = editor;
}
/** The words that were searched for are marked now. */
export const found = (key: string) => change(key, { sought: undefined });
export const textOf = (key: string) => { const sheet = sheets.get(key); return sheet?.draft ?? sheet?.text ?? ''; };

/** Shows a note that is open already, or the library. */
export async function show(key: string | null) {
  const before = get().active;
  set({ active: key });
  remember();
  const there = key && load(key);
  if (before && before !== key) void save(before, true);
  await there;
}

let retry = 0;
/** Reads a note. One that can't be read right now says so in its tab, and never looks as if it were empty. */
export const load = (key: string) => inTurn(async () => {
  const tab = tabOf(key);
  if (!tab || tab.ready) return;
  clearTimeout(retry);
  try {
    const read = await host.call('notes.read', { id: tab.id! });
    if (!read) {
      say(`“${tab.name}” is not there any more.`);
      return drop(key);
    }
    sheets.set(key, { text: read.text, changed: read.changed, dirty: false, since: 0, timer: 0 });
    change(key, { ready: true, trouble: undefined });
  } catch (e) {
    change(key, { trouble: reason(e) });
    retry = window.setTimeout(() => { if (get().active === key) void load(key); }, AGAIN);
  }
});

/** @param sought What was searched for, to go to where it is in there. */
export function openNote(id: string, sought?: string) {
  const there = get().tabs.find((t) => t.id === id);
  if (there) {
    change(there.key, { closing: undefined, sought });
    return show(there.key);
  }
  const tab = newTab({ id, named: true, name: nameOf(id), folder: folderOf(id), sought });
  set({ tabs: [...get().tabs, tab] });
  return show(tab.key);
}

export function newNote(folder = '') {
  // One that nobody has written in yet will do.
  const empty = get().tabs.find((t) => { const sheet = sheets.get(t.key); return !t.id && !t.named && !t.closing && sheet && !sheet.dirty && !textNow(sheet).trim(); });
  if (empty) change(empty.key, { folder });
  const tab = empty ?? newTab({ folder, ready: true });
  if (!empty) {
    sheets.set(tab.key, { text: '', dirty: false, since: 0, timer: 0, own: true });
    set({ tabs: [...get().tabs, tab] });
  }
  void show(tab.key);
}

/** The one that comes to the front when this one goes. */
function neighbour(key: string): string | null {
  const open = get().tabs.filter((t) => !t.closing || t.key === key), at = open.findIndex((t) => t.key === key), rest = open.filter((t) => t.key !== key);
  return rest[Math.min(at, rest.length - 1)]?.key ?? null;
}

/** Takes a tab away, whatever is in it. */
function drop(key: string) {
  const beside = neighbour(key);
  clearTimeout(sheets.get(key)?.timer);
  sheets.delete(key);
  set({ tabs: get().tabs.filter((t) => t.key !== key) });
  if (get().active === key) void show(beside);
  remember();
}

/** Out of sight at once, so that nothing more is typed in it. The rest is done behind the scenes. */
function hide(key: string) {
  const beside = neighbour(key);
  change(key, { closing: true });
  if (get().active === key) void show(beside);
}
function bringBack(key: string) {
  change(key, { closing: undefined });
  void show(key);
}

/** Puts a note away. It stays in the library. If it can't be saved, its text goes into another file, and if that fails too, it comes back. */
export async function close(key: string) {
  const tab = tabOf(key), stuck = () => tabOf(key)?.closing && sheets.get(key)?.dirty;
  if (!tab || tab.closing) return;
  hide(key);
  await save(key, true);
  for (let tries = 0; tries < 2 && stuck(); tries++) {
    await pause(1000);
    await save(key, true);
  }
  if (stuck()) {
    const name = tabOf(key)?.name || 'This note', why = sheets.get(key)?.told;
    try { say(`“${name}” could not be saved: ${why}. What you wrote is now in “${await inTurn(() => saveCopy(key))}”.`); }
    catch (e) {
      bringBack(key);
      return say(`“${name}” could not be saved: ${reason(e)}.`, 'Close it anyway', () => drop(key), { about: key, stays: true });
    }
  }
  if (tabOf(key)?.closing) await inTurn(() => discard(key)).catch(() => {});
  if (tabOf(key)?.closing && !stuck()) drop(key); // or it was opened again in the meantime
}

/** A new note that says nothing after all does not have to stay. */
async function discard(key: string) {
  const tab = tabOf(key), sheet = sheets.get(key);
  if (tab?.id && sheet?.own && !tab.named && !sheet.dirty && !sheet.text.trim()) follow(await host.call('notes.delete', { id: tab.id }));
}

export function closeOthers(key: string) {
  void show(key);
  for (const t of get().tabs) if (t.key !== key) void close(t.key);
}

export function moveTab(key: string, to: number) {
  const { tabs } = get(), tab = tabOf(key), rest = tabs.filter((t) => t !== tab);
  if (!tab) return;
  set({ tabs: [...rest.slice(0, to), tab, ...rest.slice(to)] });
  remember();
}

/** The name in the field above the note. Without one, it is called after its first line again. */
export function nameTab(key: string, typed: string) {
  const tab = tabOf(key), sheet = sheets.get(key), name = whole(typed).replace(/\s+/g, ' ').trim();
  if (!tab || !sheet || name === (tab.named ? tab.name : '')) return;
  change(key, name ? { named: true, name } : { named: false, name: tab.id ? nameOf(tab.id) : '' });
  sheet.asked = undefined;
  if (name && (!tab.id || tab.gone)) touched(key); // a name is worth a file, even if there is nothing in the note yet
  void save(key, !name);
}

// ---- the library ----------------------------------------------------------------------------------------------------------

/** Moves something in the library. What is open and unsaved is saved first. @returns Where the note is now. */
async function rearrange(what: string, id: string, job: (id: string) => Promise<Moved>): Promise<string | undefined> {
  const at = { id };
  held.add(at);
  const done = await attempt(what, async () => {
    await writeAll();
    follow(await job(at.id));
    await refresh().catch(() => {}); // the next news from the folder does it
    return true;
  });
  held.delete(at);
  return done ? at.id : undefined;
}

export async function renameNote(id: string, name: string) {
  const now = await rearrange('It could not be renamed', id, (at) => host.call('notes.rename', { id: at, name: whole(name) }));
  const open = get().tabs.find((t) => t.id === now);
  if (open) change(open.key, { named: true, name: nameOf(now!) });
}
export const moveNote = (id: string, folder: string) => rearrange('It could not be moved', id, (at) => host.call('notes.move', { id: at, folder }));
export const restoreNote = (id: string) => rearrange('It could not be brought back', id, (at) => host.call('notes.restore', { id: at }));

export async function deleteNote(id: string) {
  const open = get().tabs.find((t) => t.id === id && !t.closing)?.key;
  if (open) hide(open);
  const gone = await rearrange('It could not be deleted', id, async (at) => {
    if (open && sheets.get(open)?.dirty) throw new Error('what you wrote last is not saved yet');
    return host.call('notes.delete', { id: at });
  });
  if (open && gone === undefined) return bringBack(open);
  if (open && (!tabOf(open)?.closing || sheets.get(open)?.dirty)) return void (gone && restoreNote(gone)); // somebody opened it again before it was gone, so it is still wanted
  if (open) drop(open);
  if (gone?.startsWith(TRASH)) say(`Deleted “${nameOf(gone)}”`, 'Undo', () => void restoreNote(gone).then((back) => { if (open && back && !back.startsWith(TRASH)) void openNote(back); }));
}

/** New notes that have no file yet are in no list of the program, but in a folder all the same. */
const rehouse = (from: string, to: string | undefined) => {
  if (to !== undefined && to !== from) set({ tabs: get().tabs.map((t) => (!t.id && isIn(t.folder, from) ? { ...t, folder: to && to + t.folder.slice(from.length) } : t)) });
};

/** @returns What it is called now, which may not be quite what was asked for. */
export async function renameFolder(folder: string, name: string): Promise<string | undefined> {
  let before: string[] = [];
  const done = await rearrange('It could not be renamed', folder, () => { before = get().library.folders; return host.call('notes.renameFolder', { folder, name: whole(name) }); });
  if (done === undefined) return undefined;
  const { folders } = get().library, to = folders.includes(folder) ? folder : folders.find((f) => !before.includes(f) && folderOf(f) === folderOf(folder));
  rehouse(folder, to);
  return to;
}
export async function removeFolder(folder: string) {
  const done = await rearrange('It could not be removed', folder, () => host.call('notes.removeFolder', { folder }));
  if (done !== undefined) rehouse(folder, '');
}
export const addFolder = (name: string) => attempt('It could not be made', async () => { const made = await host.call('notes.addFolder', { name: whole(name) }); await refresh(); return made; });
export const emptyTrash = () => attempt('It could not be emptied', async () => {
  await host.call('notes.emptyTrash');
  set({ pinned: get().pinned.filter((id) => !id.startsWith(TRASH)) });
  await refresh();
});

export function togglePin(id: string) {
  const { pinned } = get();
  set({ pinned: pinned.includes(id) ? pinned.filter((p) => p !== id) : [...pinned, id] });
  remember();
}
export const sortBy = (sort: State['sort']) => { set({ sort }); remember(); };

export const search = (text: string) => attempt('The search did not work', async () => { await writeAll(); return host.call('notes.search', { text: whole(text) }); });

// ---- changes from outside -------------------------------------------------------------------------------------------------

/** Notes that somebody renamed or moved in the folder itself: gone from one place, and unchanged in another that is new. */
function movedOutside(before: Map<string, Note>, now: Map<string, Note>): Moved {
  const { pinned, tabs } = get(), fresh = [...now.values()].filter((n) => !before.has(n.id)), moved: Moved = {};
  if (fresh.length) for (const id of new Set([...pinned, ...tabs.flatMap((t) => t.id ?? [])])) {
    const was = before.get(id), to = was && !now.has(id) && fresh.find((n) => n.changed === was.changed && n.start === was.start);
    if (to) moved[id] = to.id;
  }
  return moved;
}

let looking = 0;
/** Looks at the folder again. Open notes that somebody else changed show what they say now, unless something is being typed in them. */
async function refresh() {
  const found = await host.call('notes.list'), before = new Map(get().library.notes.map((n) => [n.id, n]));
  const same = (n: Note) => { const was = before.get(n.id); return was?.changed === n.changed && was.start === n.start ? was : n; }; // then its card is not drawn again
  const library = { ...found, notes: found.notes.map(same) }, notes = new Map(library.notes.map((n) => [n.id, n]));
  follow(movedOutside(before, notes));
  set({ library });
  clearTimeout(looking);
  for (const { key } of get().tabs) {
    const tab = tabOf(key), sheet = sheets.get(key), note = tab?.id && notes.get(tab.id);
    if (!tab?.id || !sheet) continue;
    try {
      if (note) await catchUp(tab, sheet, note, library.notes.find((n) => !before.has(n.id) && n.folder === tab.folder && n.name.startsWith(`${nameOf(tab.id!)} (other version)`)));
      else if (!tab.gone && !tab.closing && !sheet.dirty && !(await host.call('notes.read', { id: tab.id }))) {
        change(key, { gone: true });
        say(`Somebody deleted the file of “${tab.name}”. The note is still open here.`, 'Save it again', () => { touched(key); void save(key); });
      }
    } catch { // it can't be read right now
      looking = window.setTimeout(look, AGAIN);
    }
  }
}

async function catchUp({ key, id, name, gone }: Tab, sheet: Sheet, note: Note, other: Note | undefined) {
  if (gone) change(key, { gone: undefined });
  if (other) say(`Another program changed “${name}” at the same time. Its version is now “${other.name}”.`, 'Open that one', () => void openNote(other.id));
  if (note.changed === sheet.changed || sheet.dirty) return;
  const read = await host.call('notes.read', { id: id! }), before = sheet.text;
  if (!read || sheet.dirty) return; // if something was typed by now, the program keeps the other version when that is saved
  [sheet.text, sheet.changed] = [read.text, read.changed];
  if (read.text !== before) sheet.editor?.show(read.text);
}

let waiting = false;
/** However much happens in the folder at once, it is looked at once more afterwards. */
function look() {
  if (waiting) return;
  waiting = true;
  void attempt('The notes could not be read', () => { waiting = false; return refresh(); });
}

// ---- the window -----------------------------------------------------------------------------------------------------------

/** The program closes the window for good after some 16 seconds, saved or not. */
const PATIENCE = 12_000;
let leaving = false, anyway = false;
/** The window is about to close. */
async function leave() {
  if (leaving) return; // one answer will do for both
  const sure = anyway;
  [leaving, anyway] = [true, false];
  (document.activeElement as HTMLElement | null)?.blur?.(); // a name that is still being typed counts
  let late = false;
  const slow = setTimeout(() => {
    late = true;
    void host.call('window.stay');
    say('Your notes are still being saved. The drive takes its time.');
  }, PATIENCE);
  for (let round = 0; round < 3 && (!round || unsaved()); round++) { // whoever wanted the window back may have gone on writing
    await saveAll();
    for (const key of [...sheets.keys()]) await inTurn(() => discard(key)).catch(() => {});
    await rememberNow();
  }
  clearTimeout(slow);
  leaving = false;
  if (late) return; // it is there again, and closes when somebody asks for that once more
  if (sure || !unsaved()) return void host.call('window.saved');
  void host.call('window.stay');
  const tab = get().tabs.find((t) => sheets.get(t.key)?.dirty), why = sheets.get(tab?.key ?? '')?.told ?? 'the program does not answer';
  say(`“${tab?.name || 'This note'}” could not be saved: ${why}.`, 'Close anyway', () => { anyway = true; void host.call('window.close'); }, { stays: true });
}

export async function startNotes() {
  const wished: string[] = []; // notes that somebody wants to see before the rest is there
  const open = (what: string) => { if (!started) wished.push(what); else if (what === 'new') newNote(); else void openNote(what); };
  host.on('showNote', open);
  host.on('notes', () => { if (started) look(); });
  host.on('window', (state) => set({ window: state }));
  host.on('leaving', () => void leave());

  const [memory, library] = await Promise.all([host.call('notes.memory').catch(() => undefined), attempt('The notes could not be read', () => host.call('notes.list'))]);
  const page = memory?.page, there = library && new Set(library.notes.map((n) => n.id));
  const tabs = (page?.tabs ?? []).filter((id) => there?.has(id) ?? true).map((id) => newTab({ id, named: true, name: nameOf(id), folder: folderOf(id) }));
  set({ ...(library && { library }), tabs, ...(memory && { window: memory.window }), pinned: page?.pinned ?? [], sort: page?.sort ?? 'changed' });
  started = true;
  try { wished.unshift(...[decodeURIComponent(location.hash.slice(1))].filter(Boolean)); } catch { /* not an address of ours */ }
  if (wished.length) wished.forEach(open);
  else await show(tabs.find((t) => t.id === page?.active)?.key ?? null);
}
