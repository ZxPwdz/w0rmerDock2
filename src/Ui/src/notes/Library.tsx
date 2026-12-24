// The home of the notes: all of them on cards, sorted into folders, to be found, opened and tidied up.
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { host, type Note } from '../bridge/host';
import { pictureIn, toHtml } from '../markdown/html';
import type { Entry } from '../menu/MenuList';
import { useStore } from '../model/store';
import {
  addFolder, deleteNote, emptyTrash, moveNote, newNote, openNote, removeFolder, renameFolder, renameNote, restoreNote, search, sortBy, togglePin, use,
} from './notes';
import { openMenu } from './Popup';

const ALL = '*', DELETED = '**';

function when(changed: string, hours24: boolean): string {
  const then = new Date(changed), now = new Date(), days = Math.round((new Date(now.toDateString()).getTime() - new Date(then.toDateString()).getTime()) / 86_400_000);
  const time = then.toLocaleTimeString([], { hour: hours24 ? '2-digit' : 'numeric', minute: '2-digit', hour12: !hours24 });
  if (days <= 0) return `Today, ${time}`;
  if (days === 1) return `Yesterday, ${time}`;
  return then.toLocaleDateString('en', { day: 'numeric', month: 'short', ...(then.getFullYear() !== now.getFullYear() && { year: 'numeric' }) });
}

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

export function Library({ shown }: { shown: boolean }) {
  const { notes, folders, deleted } = use((s) => s.library), pinned = use((s) => s.pinned), sort = use((s) => s.sort), hours24 = useStore((s) => s.hours24);
  const [place, setPlace] = useState(ALL), [text, setText] = useState(''), [hits, setHits] = useState<Map<string, string> | null>(null), [naming, setNaming] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null), words = useMemo(() => text.split(' ').filter(Boolean), [text]);
  const folder = place === ALL || place === DELETED ? '' : place;

  useEffect(() => { if (shown) field.current?.focus(); }, [shown]);
  useEffect(() => { if (folder && !folders.includes(folder)) setPlace(ALL); }, [folder, folders]);
  useEffect(() => { if (place === DELETED && !deleted.length) setPlace(ALL); }, [place, deleted]);
  useEffect(() => {
    if (!words.length) return setHits(null);
    let current = true;
    const timer = setTimeout(() => void search(text).then((found) => { if (current) setHits(new Map(found.map((h) => [h.id, h.found]))); }), 120);
    return () => { current = false; clearTimeout(timer); };
  }, [text, notes]);

  const isIn = (note: Note, f: string) => note.folder === f || note.folder.startsWith(`${f}/`);
  const all = place === DELETED ? deleted : notes.filter((n) => (hits ? hits.has(n.id) : !folder || isIn(n, folder)));
  const list = useDeferredValue([...all].sort((a, b) => Number(pinned.includes(b.id)) - Number(pinned.includes(a.id)) || (sort === 'name' ? a.name.localeCompare(b.name) : b.changed.localeCompare(a.changed))));

  const forNote = (note: Note): Entry[] => [
    { label: 'Open', strong: true, act: () => void openNote(note.id) },
    { label: pinned.includes(note.id) ? 'Unpin' : 'Keep at the top', act: () => togglePin(note.id) },
    { label: 'Rename…', act: () => setNaming(note.id) },
    ...(folders.length ? [{ label: 'Move to a folder', more: () => ['', ...folders].map((f): Entry => ({ label: f || 'No folder', checked: f === note.folder, act: () => void moveNote(note.id, f) })) }] : []),
    { label: 'Show in Explorer', act: () => void host.call('notes.reveal', { id: note.id }) },
    'line',
    { label: 'Delete', danger: true, act: () => void deleteNote(note.id) },
  ];
  const forFolder = (f: string): Entry[] => [
    { label: 'New note here', strong: true, act: () => newNote(f) },
    { label: 'Rename…', act: () => setNaming(`${f}/`) },
    'line',
    { label: 'Remove the folder', hint: 'keeps its notes', danger: true, act: () => void removeFolder(f) },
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
            ? <NameEdit key={f} name={f} done={(name) => { setNaming(null); if (name) void renameFolder(f, name).then(() => setPlace((p) => (p === f ? name : p))); }} />
            : place_(f, f.split('/').at(-1)!, notes.filter((n) => isIn(n, f)).length, { style: { paddingLeft: 12 + 14 * (f.split('/').length - 1) }, onContextMenu: (e: React.MouseEvent) => openMenu(e, forFolder(f)), ...takes(f) }))}
          {naming === '/' ? <NameEdit name="" done={(name) => { setNaming(null); if (name) void addFolder(name).then((made) => made && setPlace(made)); }} />
            : <button className="place quiet" onClick={() => setNaming('/')}><span>+ New folder</span></button>}
          {deleted.length > 0 && <><hr />{place_(DELETED, 'Deleted', deleted.length)}</>}
        </div>
      </aside>
      <section>
        <header>
          <input ref={field} id="search" className="field" type="search" aria-label="Search" placeholder="Search in all notes" spellCheck={false} value={text}
            onChange={(e) => { setText(e.target.value); if (place === DELETED) setPlace(ALL); }}
            onKeyDown={(e) => { if (e.key === 'Escape') setText(''); if (e.key === 'Enter' && hits && list[0]) void openNote(list[0].id); }} />
          <select aria-label="Order" value={sort} onChange={(e) => sortBy(e.target.value as 'name')}><option value="changed">Newest first</option><option value="name">By name</option></select>
          {place === DELETED && <button className="button" onClick={() => void emptyTrash()}>Delete for good</button>}
        </header>
        <div className="cards">
          {list.map((note) => (
            <article key={note.id} className="note-card" tabIndex={0} draggable={place !== DELETED && naming !== note.id} data-pinned={pinned.includes(note.id) || undefined}
              onDragStart={(e) => e.dataTransfer.setData('note', note.id)}
              onClick={() => (place === DELETED ? void restoreNote(note.id) : void openNote(note.id))}
              onKeyDown={(e) => { if (e.key === 'Enter') void openNote(note.id); if (e.key === 'Delete' && place !== DELETED) void deleteNote(note.id); }}
              onContextMenu={(e) => openMenu(e, place === DELETED ? [{ label: 'Bring back', strong: true, act: () => void restoreNote(note.id) }] : forNote(note))}>
              {naming === note.id ? <NameEdit name={note.name} done={(name) => { setNaming(null); if (name) void renameNote(note.id, name); }} /> : <h3><Marked text={note.name} words={hits ? words : []} /></h3>}
              {hits?.get(note.id) ? <p className="found"><Marked text={hits.get(note.id)!} words={words} /></p> : <Preview note={note} />}
              <small>{when(note.changed, hours24)}{note.folder && <span>{note.folder}</span>}{place === DELETED && <b>Bring back</b>}</small>
            </article>
          ))}
          {!list.length && <p className="nothing">{hits ? `Nothing found for “${text.trim()}”.` : 'No notes here yet. A new one is saved as soon as you write something.'}</p>}
        </div>
      </section>
    </div>
  );
}

function Preview({ note }: { note: Note }) {
  const html = useMemo(() => toHtml(note.start, pictureIn(note.folder)), [note.start, note.folder]);
  return <div className="md preview" inert dangerouslySetInnerHTML={{ __html: html }} />;
}
