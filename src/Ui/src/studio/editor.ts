// Changing a look. Every change shows on the dock at once and is saved a moment later; there is no Save button.
import { host } from '../bridge/host';
import { createStore } from '../model/createStore';
import { getState, saveConfig, themeOf, useStore } from '../model/store';
import { trimTheme, type Theme } from '../theme/theme';

interface Editor {
  /** The look as it is being changed. Null while it is just what was saved. */
  draft: Theme | null;
  past: Theme[];
  future: Theme[];
}

const { get, set, use } = createStore<Editor>({ draft: null, past: [], future: [] });
export const useEditor = use;

const current = () => get().draft ?? themeOf(getState());

/** The look on show, unsaved changes included. */
export function useLook(): Theme {
  const saved = useStore(themeOf), draft = use((s) => s.draft);
  return draft ?? saved;
}

/** "Mine", or "Mine 2" if there is one already. */
export function freeName(wanted: string, taken: string[]): string {
  const base = wanted.replace(/ \d+$/, '');
  let name = wanted;
  for (let n = 2; taken.includes(name); n++) name = `${base} ${n}`;
  return name;
}

const names = () => getState().themes.map((t) => t.name);

/** The looks that come with the dock stay as they are: changing one starts a copy. */
const own = (look: Theme): Theme =>
  look.builtIn ? { ...look, builtIn: undefined, group: undefined, id: '', name: freeName(`My ${look.name}`, names()) } : look;

// ---- changing -------------------------------------------------------------------------------------------------------

const SAME_GESTURE = 1000;
let gesture = { what: '', at: 0 };

export function change(patch: Partial<Theme>) {
  const before = current(), { past } = get();
  // Dragging a slider is one step to undo, not a hundred.
  const what = Object.keys(patch).join(), now = performance.now();
  const goesOn = what === gesture.what && now - gesture.at < SAME_GESTURE && past.length > 0;
  gesture = { what, at: now };
  // The dock's own choice wins, so the look's would not be seen.
  for (const own of ['hoverLight', 'divider'] as const) if (patch[own] && getState().config[own] !== 'look') saveConfig({ [own]: 'look' });
  show({ ...own(before), ...patch }, goesOn ? past : [...past, before], []);
}

export const undo = () => step('past', 'future');
export const redo = () => step('future', 'past');

function step(from: 'past' | 'future', to: 'past' | 'future') {
  const s = get(), wanted = s[from].at(-1);
  if (!wanted) return;
  gesture.what = '';
  const now = own(current());
  const lists = { [from]: s[from].slice(0, -1), [to]: [...s[to], now] } as Pick<Editor, 'past' | 'future'>;
  // It stays the same look: only its settings go back.
  show({ ...wanted, id: now.id, name: now.name, builtIn: undefined }, lists.past, lists.future);
}

let version = 0, frame = 0, timer = 0;

function show(draft: Theme, past: Theme[], future: Theme[]) {
  version++;
  set({ draft, past, future });
  frame ||= requestAnimationFrame(() => {
    frame = 0;
    if (get().draft) void host.call('theme.preview', { theme: get().draft });
  });
  clearTimeout(timer);
  timer = window.setTimeout(() => void save(), 400);
}

// ---- saving ---------------------------------------------------------------------------------------------------------

let saving: Promise<void> | null = null;

/** Saves what was changed, if anything. One at a time, so that a new look never gets saved as two. */
export const save = () => (saving ??= saveAll().finally(() => { saving = null; }));

async function saveAll() {
  clearTimeout(timer);
  for (let { draft } = get(); draft; { draft } = get()) {
    const saved = version;
    const id = await host.call('theme.save', { theme: trimTheme(draft) });
    if (id !== draft.id) {
      set({ draft: { ...get().draft!, id } });
      saveConfig({ theme: id });
    }
    if (version !== saved) continue; // changed in the meantime
    set({ draft: null });
    void host.call('theme.preview', { theme: null });
  }
}

// ---- looks as a whole -----------------------------------------------------------------------------------------------

export async function select(id: string) {
  await save();
  set({ past: [], future: [] });
  saveConfig({ theme: id });
}

export async function duplicate() {
  await save();
  const look = current();
  await select(await host.call('theme.copy', { id: look.id, name: freeName(look.name, names()) }));
}

export async function remove() {
  await save();
  const { themes } = getState(), look = current(), at = themes.indexOf(look);
  const next = themes[at + 1] ?? themes[at - 1];
  await select(next.id); // first, so that the dock is never without a look
  await host.call('theme.delete', { id: look.id });
}

export async function exportLook() {
  await save();
  await host.call('theme.export', { id: current().id });
}

export async function importLook() {
  const id = await host.call('theme.import');
  if (id) await select(id);
}

export async function choosePicture(key: 'skin' | 'logo' | 'plateBack' | 'plateFront') {
  // Pictures are kept with the look, so it has to be one of yours, and on disk.
  if (current().builtIn) show(own(current()), [...get().past, current()], []);
  await save();
  const picked = await host.call('theme.picture', { id: current().id });
  if (!picked) return;
  const { file, accent, accent2 } = picked;
  // Menus and folders take on the colours found in a skin.
  change(key === 'skin' ? { skin: file, accent, accent2, accentFlow: accent === accent2 ? 'across' : 'down' } : { [key]: file });
}
