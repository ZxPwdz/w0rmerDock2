// The notes on the desktop: a list of all of them, or the one that was chosen, formatted, to be read and ticked off. Its title
// opens it where it can be written, and the arrow before it leads back to the list.
import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { host } from '../bridge/host';
import { pictureIn, toHtml } from '../markdown/html';
import type { DeskPanel } from '../model/config';
import { change, listNotes, newNote, openNote, placeOf } from './actions';
import { Head } from './Head';
import { NOTE_MOST } from './place';
import { tickBox, useLatest, useSheet } from './sheets';
import { desk, say } from './store';

const folderOf = (id: string) => id.split('/').slice(0, -1).join('/');
const nameOf = (id: string) => id.split('/').at(-1)!.replace(/\.md$/i, '');

export function NotePanel({ panel }: { panel: DeskPanel }) {
  const { note } = panel, sheet = useSheet(note);
  if (!note) return <><Head>Notes</Head><Body key="all" panel={panel}><All panel={panel} /></Body></>;
  return (
    <>
      <Head>
        <button className="back" title="All notes" aria-label="All notes" onClick={() => listNotes(panel.id)}><svg viewBox="0 0 12 12"><path d="M7.5 2.5 4 6l3.5 3.5" /></svg></button>
        <button className="desk-title" title="Open it in the notes" disabled={sheet?.state === 'gone'} onClick={() => openNote(note)}>{nameOf(note)}</button>
      </Head>
      <Body key={note} panel={panel}>
        {sheet?.state === 'there' ? <Text panel={panel} id={note} text={sheet.text} />
          : sheet?.state === 'gone' ? <><p className="quiet">This note is gone. Which one should be here instead?</p><All panel={panel} /></>
          : sheet?.state === 'locked' && <p className="quiet">This note can't be read right now.</p>}
      </Body>
    </>
  );
}

/** Tells the panel how tall it wants to be, and scrolls what is beyond the most it can get. */
function Body({ panel, children }: { panel: DeskPanel; children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null), height = desk.use((s) => s.notes[panel.id]);
  useLayoutEffect(() => {
    const measure = () => {
      const { offsetHeight } = inner.current!, { notes } = desk.get();
      if (offsetHeight && notes[panel.id] !== offsetHeight) desk.set({ notes: { ...notes, [panel.id]: offsetHeight } });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(inner.current!);
    return () => observer.disconnect();
  }, [panel.id]);
  return <div className="note-body" data-scrolls={height > NOTE_MOST || undefined}><div ref={inner}>{children}</div></div>;
}

/** The text without a heading that only says once more what the panel's title says. */
function withoutTitle(text: string, title: string) {
  const [first] = text.split('\n', 1);
  return first.startsWith('# ') && first.slice(2).trim() === title ? text.slice(first.length) : text;
}

function Text({ panel, id, text: whole }: { panel: DeskPanel; id: string; text: string }) {
  const text = withoutTitle(whole, nameOf(id)), html = useMemo(() => toHtml(text, pictureIn(folderOf(id))), [id, text]);
  const click = (e: React.MouseEvent<HTMLElement>) => {
    const target = e.target as Element, link = target.closest('a');
    if (link) {
      e.preventDefault();
      void host.call('link.open', { url: link.getAttribute('href') ?? '' });
    } else if (target.matches('.box')) {
      const boxes = [...e.currentTarget.querySelectorAll('.box')];
      tickBox(id, boxes.indexOf(target)).catch((e: Error) => say(placeOf(panel), e.message));
    }
  };
  if (!text.trim()) return <p className="quiet">Nothing in it yet.</p>;
  return <div className="md" onClick={click} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** All notes, the one that was changed last at the top. A click shows it here. */
function All({ panel }: { panel: DeskPanel }) {
  const notes = useLatest(true);
  return (
    <div className="choice">
      <button className="new" onClick={() => void newNote(panel)}>New note</button>
      {notes?.map((n) => <button key={n.id} title={n.name} onClick={() => change(panel.id, { note: n.id })}><span>{n.name}</span>{n.folder && <small>{n.folder}</small>}</button>)}
    </div>
  );
}
