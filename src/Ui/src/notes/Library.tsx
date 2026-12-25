// The home of the notes: all of them on cards, sorted into folders, to be found, opened and tidied up.
import { memo, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { host, type Note } from '../bridge/host';
import { pictureIn, toHtml } from '../markdown/html';
import type { Entry } from '../menu/MenuList';
import { useStore } from '../model/store';
import {
  addFolder, beginning, deleteNote, emptyTrash, get, moveNote, newNote, openNote, removeFolder, renameFolder, renameNote, restoreNote, search, sortBy, togglePin, use,
} from './notes';
import { openMenu } from './Popup';

const ALL = '*', DELETED = '**';

const formats = [true, false].map((hour12) => new Intl.DateTimeFormat([], { hour: hour12 ? 'numeric' : '2-digit', minute: '2-digit', hour12 }));
function when(changed: string, hours24: boolean): string {
  const then = new Date(changed), now = new Date(), days = Math.round((new Date(now.toDateString()).getTime() - new Date(then.toDateString()).getTime()) / 86_400_000);
  if (days <= 0) return `Today, ${formats[Number(hours24)].format(then)}`;
  if (days === 1) return `Yesterday, ${formats[Number(hours24)].format(then)}`;
  return then.toLocaleDateString('en', { day: 'numeric', month: 'short', ...(then.getFullYear() !== now.getFullYear() && { year: 'numeric' }) });
}
const { compare } = new Intl.Collator(undefined, { numeric: true });

/** A field in the place of a name, until Enter or a click elsewhere. */
function NameEdit({ name, done }: { name: string; done: (name: string | null) => void }) {
  const field = useRef<HTMLInputElement>(null), over = useRef(false);
  useEffect(() => field.current!.select(), []);
  const end = (keep: boolean) => { if (over.current) return; over.current = true; const now = field.current!.value.trim(); done(keep && now && now !== name ? now : null); };
  return <input ref={field} className="field name-edit" autoFocus defaultValue={name} maxLength={80} spellCheck={false} aria-label="Name" onClick={(e) => e.stopPropagation()}
    onBlur={() => end(true)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false); }} />;
}

/** The words that were searched for stand out. */
function Marked({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return text;
  const parts = text.split(new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi'));
  return parts.map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));
}

function Preview({ note }: { note: Note }) {
  const html = useMemo(() => toHtml(beginning(note), pictureIn(note.folder)), [note]);
  return <div className="md preview" inert dangerouslySetInnerHTML={{ __html: html }} />;
}

interface CardProps {
  note: Note;
  time: string;
  pinned: boolean;
  deleted: boolean;
  /** What was searched for, and where it is in there. */
  words: string[];
  hit?: string;
  naming: boolean;
  setNaming: (id: string | null) => void;
}
/** Only drawn again if something about its own note is different, however many there are. */
const Card = memo(function Card({ note, time, pinned, deleted, words, hit, naming, setNaming }: CardProps) {
  const { id, name, folder } = note, open = () => void (deleted ? restoreNote(id) : openNote(id, words.join(' ') || undefined));
  const menu = (): Entry[] => {
    const { folders } = get().library;
    return deleted ? [{ label: 'Bring back', strong: true, act: open }] : [
      { label: 'Open', strong: true, act: open },
      { label: pinned ? 'Unpin' : 'Keep at the top', act: () => togglePin(id) },
      { label: 'Rename…', act: () => setNaming(id) },
      ...(folders.length ? [{ label: 'Move to a folder', more: () => ['', ...folders].map((f): Entry => ({ label: f || 'No folder', checked: f === folder, act: () => void moveNote(id, f) })) }] : []),
      { label: 'Show in Explorer', act: () => void host.call('notes.reveal', { id }) },
      'line',
      { label: 'Delete', danger: true, act: () => void deleteNote(id) },
    ];
  };
  return (
    <article className="note-card" tabIndex={0} draggable={!deleted && !naming} data-pinned={pinned || undefined}
      onDragStart={(e) => e.dataTransfer.setData('note', id)} onClick={open} onContextMenu={(e) => openMenu(e, menu())}
      onKeyDown={(e) => { if (e.key === 'Enter') open(); if (e.key === 'Delete' && !deleted) void deleteNote(id); }}>
      {naming ? <NameEdit name={name} done={(to) => { setNaming(null); if (to) void renameNote(id, to); }} /> : <h3><Marked text={name} words={words} /></h3>}
      {hit ? <p className="found"><Marked text={hit} words={words} /></p> : <Preview note={note} />}
      <small>{time}{folder && <span>{folder}</span>}{deleted && <b>Bring back</b>}</small>
    </article>
  );
});

const NONE: string[] = [];
const isIn = (note: Note, folder: string) => note.folder === folder || note.folder.startsWith(`${folder}/`);

export function Library({ shown }: { shown: boolean }) {
  // Nothing is drawn here while a note is open in front of it.
  const seen = useRef(get().library), library = use((s) => (shown ? s.library : seen.current)), { notes, folders, deleted } = seen.current = library;
  const pinned = use((s) => s.pinned), sort = use((s) => s.sort), hours24 = useStore((s) => s.hours24);
  const [place, setPlace] = useState(ALL), [text, setText] = useState(''), [hits, setHits] = useState<Map<string, string> | null>(null), [naming, setNaming] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null), renaming = useRef(false), words = useMemo(() => text.split(' ').filter(Boolean), [text]);
  const inTrash = place === DELETED, folder = place === ALL || inTrash ? '' : place;

  useLayoutEffect(() => { if (shown) field.current?.focus(); }, [shown]); // before anybody sees it, or the first letter could get lost
  useEffect(() => { if (folder && !folders.includes(folder) && !renaming.current) setPlace(ALL); }, [folder, folders]);
  useEffect(() => { if (inTrash && !deleted.length) setPlace(ALL); }, [inTrash, deleted]);
  useEffect(() => {
    if (!words.length) return setHits(null);
    let current = true;
    const timer = setTimeout(() => void search(text).then((found) => { if (current && found) setHits(new Map(found.map((h) => [h.id, h.found]))); }), 120);
    return () => { current = false; clearTimeout(timer); };
  }, [text, notes]);

  const list = useDeferredValue(useMemo(() => {
    const top = new Set(pinned), all = inTrash ? deleted : notes.filter((n) => (hits ? hits.has(n.id) : !folder || isIn(n, folder)));
    return all.map((n): [note: Note, pinned: boolean] => [n, top.has(n.id)])
      .sort(([a, up], [b, down]) => Number(down) - Number(up) || (sort === 'name' ? compare(a.name, b.name) : b.changed.localeCompare(a.changed)));
  }, [notes, deleted, inTrash, folder, hits, pinned, sort]));

  const rename = (from: string, name: string | null) => {
    setNaming(null);
    if (!name) return;
    renaming.current = true;
    void renameFolder(from, name).then((to) => { renaming.current = false; setPlace((p) => (p === from ? to ?? p : p)); });
  };
  const forFolder = (f: string): Entry[] => [
    { label: 'New note here', strong: true, act: () => newNote(f) },
    { label: 'Rename…', act: () => setNaming(`${f}/`) },
    'line',
    { label: 'Remove the folder', hint: 'keeps its notes', danger: true, act: () => void removeFolder(f) },
  ];
  const forGood = (): Entry[] => [
    { title: deleted.length === 1 ? 'It can’t be brought back then' : `These ${deleted.length} can’t be brought back then` },
    { label: 'Delete for good', danger: true, act: () => void emptyTrash() },
    { label: 'Keep', act: () => {} },
  ];
  const place_ = (id: string, name: string, count: number, more: object = {}) => (
    <button key={id} className="place" aria-current={!hits && place === id || undefined} onClick={() => { setPlace(id); setText(''); }} {...more}><span>{name}</span><small>{count}</small></button>
  );
  const takes = (f: string) => ({
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes('note')) { e.preventDefault(); e.currentTarget.setAttribute('data-over', ''); } },
    onDragLeave: (e: React.DragEvent) => e.currentTarget.removeAttribute('data-over'),
    onDrop: (e: React.DragEvent) => { e.currentTarget.removeAttribute('data-over'); const id = e.dataTransfer.getData('note'); if (id) { e.preventDefault(); void moveNote(id, f); } },
  });

  return (
    <div className="library-page" hidden={!shown}>
      <aside>
        <button className="button main" onClick={() => newNote(folder)}>New note</button>
        <div className="places">
          {place_(ALL, 'All notes', notes.length, takes(''))}
          {folders.map((f) => naming === `${f}/`
            ? <NameEdit key={f} name={f.split('/').at(-1)!} done={(name) => rename(f, name)} />
            : place_(f, f.split('/').at(-1)!, notes.filter((n) => isIn(n, f)).length, { style: { paddingLeft: 12 + 14 * (f.split('/').length - 1) }, onContextMenu: (e: React.MouseEvent) => openMenu(e, forFolder(f)), ...takes(f) }))}
          {naming === '/' ? <NameEdit name="" done={(name) => { setNaming(null); if (name) void addFolder(name).then((made) => made && setPlace(made)); }} />
            : <button className="place quiet" onClick={() => setNaming('/')}><span>+ New folder</span></button>}
          {deleted.length > 0 && <><hr />{place_(DELETED, 'Deleted', deleted.length)}</>}
        </div>
      </aside>
      <section>
        <header>
          <input ref={field} id="search" className="field" type="search" aria-label="Search" placeholder="Search in all notes" spellCheck={false} value={text}
            onChange={(e) => { setText(e.target.value); if (inTrash) setPlace(ALL); }}
            onKeyDown={(e) => { if (e.key === 'Escape') setText(''); if (e.key === 'Enter' && hits && list[0]) void openNote(list[0][0].id, text); }} />
          <select aria-label="Order" value={sort} onChange={(e) => sortBy(e.target.value as 'name')}><option value="changed">Newest first</option><option value="name">By name</option></select>
          {inTrash && <button className="button" onClick={(e) => openMenu(e, forGood())}>Delete for good</button>}
        </header>
        <div className="cards">
          {list.map(([note, top]) => (
            <Card key={note.id} note={note} time={when(note.changed, hours24)} pinned={top} deleted={inTrash} words={hits ? words : NONE} hit={hits?.get(note.id)} naming={naming === note.id} setNaming={setNaming} />
          ))}
          {!list.length && <p className="nothing">{hits ? `Nothing found for “${text.trim()}”.` : 'No notes here yet. A new one is saved as soon as you write something.'}</p>}
        </div>
      </section>
    </div>
  );
}
