// The notes of the stand-in for the program: the same rules as in src/Host/Services/NotesStore.cs, but only in memory.
import type { Calls, Moved, Note, NoteLibrary, NotesMemory } from './host';

const TRASH = '.trash/';
interface File { text: string; changed: string }

const tidy = (name: string) => name.replace(/[\\/:*?"<>|\p{Cc}]/gu, ' ').split(' ').filter(Boolean).join(' ').replace(/^\.+/, '').slice(0, 80).replace(/[. ]+$/, '');
const folderOf = (id: string) => id.split('/').slice(0, -1).join('/');
const nameOf = (id: string) => id.split('/').at(-1)!.replace(/\.md$/, '');
const inside = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);

type NoteCalls = { [M in keyof Calls as M extends `notes.${string}` ? M : never]: (args: Exclude<Calls[M][0], void>) => Calls[M][1] | Promise<Calls[M][1]> };

export function createNotes(start: Record<string, string>, tell: () => void) {
  const files = new Map<string, File>(), folders = new Set<string>();
  let memory: NotesMemory | undefined, clock = Date.now() - 86_400_000 * 9;
  const now = () => new Date((clock = Math.max(Date.now(), clock + 1))).toISOString();

  const addFolder = (folder: string) => folder.split('/').forEach((_, i, all) => { if (folder) folders.add(all.slice(0, i + 1).join('/')); });
  Object.entries(start).forEach(([id, text], i, all) => {
    files.set(id, { text, changed: new Date(Date.now() - (all.length - i) * 5_400_000 * (all.length - i)).toISOString() });
    if (!id.startsWith(TRASH)) addFolder(folderOf(id));
  });

  const free = (folder: string, name: string, except?: string) => {
    for (let n = 1; ; n++) {
      const id = `${inside(folder, tidy(name) || 'New note')}${n > 1 ? ` ${n}` : ''}.md`;
      if (id === except || ![...files.keys()].some((k) => k.toLowerCase() === id.toLowerCase() && k !== except)) return id;
    }
  };
  const describe = (id: string): Note => {
    const { text, changed } = files.get(id)!, folder = folderOf(id);
    return { id, name: nameOf(id), folder: folder.startsWith('.trash') ? folder.slice(TRASH.length) : folder, changed, start: text.slice(0, 800) };
  };
  const put = (id: string, folder: string, name: string): Moved => {
    const file = files.get(id), to = free(folder, name, id);
    if (!file) throw new Error(`Could not find file '${id}'.`);
    if (to === id) return {};
    files.delete(id);
    files.set(to, file);
    if (!to.startsWith(TRASH)) addFolder(folderOf(to));
    tell();
    return { [id]: to };
  };
  const putAll = (from: string, to: (id: string) => Moved): Moved => Object.assign({}, ...[...files.keys()].filter((id) => id.startsWith(`${from}/`)).map(to));

  const answers: NoteCalls = {
    'notes.open': ({ id }) => void open(`notes.html${id ? `#${encodeURIComponent(id)}` : ''}`),
    'notes.list': (): NoteLibrary => {
      const all = [...files.keys()].map(describe);
      return {
        notes: all.filter((n) => !n.id.startsWith(TRASH)), deleted: all.filter((n) => n.id.startsWith(TRASH)),
        folders: [...folders].sort((a, b) => a.localeCompare(b)),
      };
    },
    'notes.read': ({ id }) => files.get(id),
    'notes.search': ({ text }) => {
      const words = text.toLowerCase().split(' ').filter(Boolean);
      return !words.length ? [] : [...files].filter(([id]) => !id.startsWith(TRASH)).flatMap(([id, { text }]) => {
        const all = text.toLowerCase(), places = words.map((w) => all.indexOf(w));
        if (!words.every((w, i) => places[i] >= 0 || nameOf(id).toLowerCase().includes(w))) return [];
        const at = Math.min(...places.filter((p) => p >= 0)), line = Number.isFinite(at) ? text.lastIndexOf('\n', at) + 1 : 0;
        return [{ id, found: Number.isFinite(at) ? text.slice(Math.max(line, at - 36), at + 110).split('\n')[0] : '' }];
      });
    },
    'notes.write': ({ id, text, known }) => {
      const old = files.get(id);
      if (old?.text === text) return old.changed;
      if (old && known && Date.parse(old.changed) - Date.parse(known) > 2000) files.set(free(folderOf(id), `${nameOf(id)} (other version)`), old);
      const changed = now();
      files.set(id, { text, changed });
      tell();
      return changed;
    },
    'notes.create': ({ folder, name, text }) => {
      const id = free(folder, name);
      files.set(id, { text, changed: now() });
      addFolder(folder);
      tell();
      return describe(id);
    },
    'notes.rename': ({ id, name }) => put(id, folderOf(id), name),
    'notes.move': ({ id, folder }) => put(id, folder, nameOf(id)),
    'notes.delete': ({ id }) => put(id, `${TRASH}${folderOf(id)}`.replace(/\/$/, ''), nameOf(id)),
    'notes.restore': ({ id }) => put(id, folderOf(id.slice(TRASH.length)), nameOf(id)),
    'notes.emptyTrash': () => { for (const id of files.keys()) if (id.startsWith(TRASH)) files.delete(id); tell(); },
    'notes.addFolder': ({ name }) => {
      let folder = tidy(name) || 'New folder';
      for (let n = 2; folders.has(folder); n++) folder = `${tidy(name) || 'New folder'} ${n}`;
      addFolder(folder);
      tell();
      return folder;
    },
    'notes.renameFolder': ({ folder, name }) => {
      const to = tidy(name) || folder;
      if (to === folder) return {};
      for (const f of [...folders]) if (f === folder || f.startsWith(`${folder}/`)) { folders.delete(f); addFolder(to + f.slice(folder.length)); }
      return putAll(folder, (id) => put(id, folderOf(to + id.slice(folder.length)), nameOf(id)));
    },
    'notes.removeFolder': ({ folder }) => {
      const moved = putAll(folder, (id) => put(id, '', nameOf(id)));
      for (const f of [...folders]) if (f === folder || f.startsWith(`${folder}/`)) folders.delete(f);
      tell();
      return moved;
    },
    'notes.picture': ({ data, type }) => URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type })),
    'notes.reveal': () => {},
    'notes.memory': () => ({ page: memory, window: { maximized: false, onTop: false } }),
    'notes.remember': ({ page }) => { memory = page; },
  };

  return {
    answers,
    files,
    /** What another program does to the folder, for the tests. */
    outside: (id: string, text: string | null) => {
      if (text === null) files.delete(id);
      else files.set(id, { text, changed: now() });
      tell();
    },
    remembered: () => memory,
    remember: (page: NotesMemory) => { memory = page; },
  };
}

/** What is in the notes when the pages run in a browser, and in the pictures for the README. */
export const examples: Record<string, string> = {
  'Shopping.md': '- [ ] Coffee\n- [x] Oat milk\n- [ ] Dishwasher tabs\n- [ ] Something nice for Sunday\n',
  'Projects/Backup script.md': '# Backup script\n\nCopies the project folder to the stick, **only what changed**.\n\n```powershell\nparam([string]$Target = "F:\\Backup")\n\n$source = "E:\\Git.Projects"\nforeach ($folder in Get-ChildItem $source -Directory) {\n    robocopy $folder.FullName (Join-Path $Target $folder.Name) /MIR /XD node_modules bin obj\n    if ($LASTEXITCODE -ge 8) { Write-Warning "$($folder.Name) failed" }\n}\n```\n\n> Test it with `/L` first: that only lists what would happen.\n',
  'Projects/Dock ideas.md': '# Dock ideas\n\n## Next\n\n- [x] Notes with tabs\n- [x] Panels on the desktop\n- [ ] Weather\n- [ ] A second monitor\n\n## Sizes\n\n| Name   | Icons | Scale |\n| ------ | ----: | ----: |\n| Small  |    40 |  77 % |\n| Normal |    52 | 100 % |\n| Large  |    64 | 123 % |\n\n---\n\nThe glow wants ~~more~~ *less* light on white wallpapers.\n',
  'Home/Router.md': '# Router\n\n1. Hold the button at the back for **10 seconds**\n2. Wait until the light is steady\n3. Open `192.168.178.1`\n\nThe manual is [on their site](https://example.com/manual).\n',
  'Home/Film list.md': '- Arrival\n- The Prestige\n- Kiki\'s Delivery Service\n- *Something with trains*\n',
  'Welcome.md': '# Welcome to your notes\n\nWrite here as in any editor. **Bold**, *italic* and `code` work with the buttons above, with the usual keys, or by typing the signs of Markdown.\n\n- Every note is a real `.md` file in the dock\'s data folder\n- Paste code, and its language is recognised\n- Close a tab, and the note waits in the library\n\n```csharp\npublic static string Greet(string name) => $"Hello {name}!"; // coloured as you type\n```\n',
};
