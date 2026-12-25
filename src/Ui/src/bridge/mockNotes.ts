// The notes of the stand-in for the program: the same rules as in src/Host/Services/NotesStore.cs, but only in memory.
import type { Calls, Moved, Note, NoteLibrary, NotesMemory } from './host';

const TRASH = '.trash/', LONGEST = 80;
interface File { text: string; changed: string }

function tidy(name: string): string {
  let good = name.replace(/[\\/:*?"<>|\p{Cc}\s]+/gu, ' ').replace(/^[. ]+/, '').trimEnd();
  if (good.length > LONGEST) good = good.slice(0, LONGEST).replace(/\p{Cs}$/u, '');
  good = good.replace(/[. ]+$/, '');
  return /^(con|prn|aux|nul|(com|lpt)[\d¹²³])(\..*)?$/i.test(good) ? `${good}_` : good;
}
const folderOf = (id: string) => id.split('/').slice(0, -1).join('/');
const nameOf = (id: string) => id.split('/').at(-1)!.replace(/\.md$/i, '');
const inside = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);
const alike = (a: string, b: string | undefined) => a.toLowerCase() === b?.toLowerCase();

type NoteCalls = { [M in keyof Calls as M extends `notes.${string}` ? M : never]: (args: Exclude<Calls[M][0], void>) => Calls[M][1] | Promise<Calls[M][1]> };

export function createNotes(start: Record<string, string>, tell: () => void) {
  const files = new Map<string, File>(), folders = new Set<string>();
  /** What the page thinks a note says: the text it was given, or the one it saved last. */
  const handed = new Map<string, string>();
  /** Notes that another program holds on to: they can neither be read nor written nor moved. */
  const locked = new Set<string>();
  let memory: NotesMemory | undefined, clock = Date.now() - 86_400_000 * 9;
  const now = () => new Date((clock = Math.max(Date.now(), clock + 1))).toISOString();
  const free = (id: string) => { if (locked.has(id)) throw new Error(`The process cannot access the file '${id}' because it is being used by another process.`); };

  const addFolder = (folder: string) => folder.split('/').forEach((_, i, all) => { if (folder) folders.add(all.slice(0, i + 1).join('/')); });
  Object.entries(start).forEach(([id, text], i, all) => {
    files.set(id, { text, changed: new Date(Date.now() - (all.length - i) * 5_400_000 * (all.length - i)).toISOString() });
    if (!id.startsWith(TRASH)) addFolder(folderOf(id));
  });

  const numbered = (name: string, otherwise: string, taken: (name: string) => boolean) => {
    const good = tidy(name) || otherwise;
    for (let n = 1; ; n++) if (!taken(n > 1 ? `${good} ${n}` : good)) return n > 1 ? `${good} ${n}` : good;
  };
  const place = (folder: string, name: string, except?: string) =>
    `${inside(folder, numbered(name, 'New note', (n) => { const id = `${inside(folder, n)}.md`; return !alike(id, except) && [...files.keys()].some((k) => alike(k, id)); }))}.md`;
  const freeFolder = (name: string, except?: string) => {
    const beside = except === undefined ? '' : folderOf(except);
    return inside(beside, numbered(alike(tidy(name), 'pictures') ? `${name}_` : name, 'New folder', (n) => !alike(inside(beside, n), except) && [...folders].some((f) => alike(f, inside(beside, n)))));
  };
  const describe = (id: string): Note => {
    const { text, changed } = files.get(id)!, folder = folderOf(id);
    return { id, name: nameOf(id), folder: folder.startsWith('.trash') ? folder.slice(TRASH.length) : folder, changed, start: locked.has(id) ? '' : text.slice(0, 800) };
  };
  const put = (id: string, folder: string, name: string): Moved => {
    const file = files.get(id), to = place(folder, name, id);
    if (to === id || !file) return {};
    free(id);
    files.delete(id);
    files.set(to, file);
    const text = handed.get(id);
    handed.delete(id);
    if (text === undefined) handed.delete(to);
    else handed.set(to, text);
    if (!to.startsWith(TRASH)) addFolder(folderOf(to));
    tell();
    return { [id]: to };
  };
  const putAll = (from: string, to: (id: string) => Moved): Moved => Object.assign({}, ...[...files.keys()].filter((id) => id.startsWith(`${from}/`)).map(to));
  const within = (folder: string) => [...folders].filter((f) => f === folder || f.startsWith(`${folder}/`));

  const answers: NoteCalls = {
    'notes.open': ({ id }) => void open(`notes.html${id ? `#${encodeURIComponent(id)}` : ''}`),
    'notes.list': (): NoteLibrary => {
      const all = [...files.keys()].map(describe);
      return {
        notes: all.filter((n) => !n.id.startsWith(TRASH)), deleted: all.filter((n) => n.id.startsWith(TRASH)),
        folders: [...folders].sort((a, b) => a.localeCompare(b)),
      };
    },
    'notes.read': ({ id }) => {
      free(id);
      const file = files.get(id);
      if (file) handed.set(id, file.text);
      return file && { ...file };
    },
    'notes.search': ({ text }) => {
      const words = text.toLowerCase().split(' ').filter(Boolean);
      return !words.length ? [] : [...files].filter(([id]) => !id.startsWith(TRASH)).flatMap(([id, { text }]) => {
        const all = text.toLowerCase(), places = words.map((w) => all.indexOf(w));
        if (!words.every((w, i) => places[i] >= 0 || nameOf(id).toLowerCase().includes(w))) return [];
        const at = Math.min(...places.filter((p) => p >= 0)), line = Number.isFinite(at) ? text.lastIndexOf('\n', at - 1) + 1 : 0;
        return [{ id, found: Number.isFinite(at) ? text.slice(Math.max(line, at - 36), at + 110).split('\n')[0] : '' }];
      });
    },
    'notes.write': ({ id, text, known }) => {
      const old = files.get(id);
      free(id);
      if (old?.text === text) {
        handed.set(id, text);
        return old.changed;
      }
      if (old && known && (old.changed !== known || (handed.has(id) && handed.get(id) !== old.text))) files.set(place(folderOf(id), `${nameOf(id)} (other version)`), old);
      const changed = now();
      files.set(id, { text, changed });
      handed.set(id, text);
      addFolder(folderOf(id));
      tell();
      return changed;
    },
    'notes.create': ({ folder, name, text }) => {
      const id = place(folder, name);
      files.set(id, { text, changed: now() });
      handed.set(id, text);
      addFolder(folder);
      tell();
      return describe(id);
    },
    'notes.rename': ({ id, name }) => put(id, folderOf(id), name),
    'notes.move': ({ id, folder }) => put(id, folder, nameOf(id)),
    'notes.delete': ({ id }) => (id.startsWith(TRASH) ? {} : put(id, `${TRASH}${folderOf(id)}`.replace(/\/$/, ''), nameOf(id))),
    'notes.restore': ({ id }) => (id.startsWith(TRASH) ? put(id, folderOf(id.slice(TRASH.length)), nameOf(id)) : {}),
    'notes.emptyTrash': () => { for (const id of [...files.keys()]) if (id.startsWith(TRASH)) files.delete(id); tell(); },
    'notes.addFolder': ({ name }) => {
      const folder = freeFolder(name);
      addFolder(folder);
      tell();
      return folder;
    },
    'notes.renameFolder': ({ folder, name }) => {
      const to = freeFolder(name, folder);
      if (to === folder) return {};
      for (const f of within(folder)) { folders.delete(f); addFolder(to + f.slice(folder.length)); }
      tell();
      return putAll(folder, (id) => put(id, folderOf(to + id.slice(folder.length)), nameOf(id)));
    },
    'notes.removeFolder': ({ folder }) => {
      const moved = putAll(folder, (id) => put(id, '', nameOf(id)));
      for (const f of within(folder)) folders.delete(f);
      tell();
      return moved;
    },
    'notes.picture': ({ data, type }) => URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type })),
    'notes.reveal': () => {},
    'notes.memory': () => ({ page: memory, window: { maximized: false, onTop: false } }),
    'notes.remember': ({ page }) => { memory = page; },
  };
  // Half an emoji does not get through to the program.
  for (const [method, answer] of Object.entries(answers) as [string, (args: unknown) => unknown][]) Object.assign(answers, { [method]: (args: unknown) => {
    if (!Object.values(args ?? {}).every((v) => typeof v !== 'string' || v.isWellFormed())) throw new Error('This is not text.');
    return answer(args);
  } });

  return {
    answers,
    files,
    locked,
    /** What another program does to the folder, for the tests. */
    outside: (id: string, text: string | null) => {
      if (text === null) files.delete(id);
      else { files.set(id, { text, changed: now() }); if (!id.startsWith(TRASH)) addFolder(folderOf(id)); }
      tell();
    },
    /** Somebody renames or moves a file in the Explorer: it says the same as before, and was changed when it was. */
    movedOutside: (id: string, to: string) => {
      files.set(to, files.get(id)!);
      files.delete(id);
      addFolder(folderOf(to));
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
