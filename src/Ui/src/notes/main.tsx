import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { host } from '../bridge/host';
import { startStore, themeOf, useStore } from '../model/store';
import { themeStyle } from '../plate/Plate';
import { finder } from './FindBar';
import { Library } from './Library';
import { NoteEditor } from './NoteEditor';
import { attempt, close, closeOthers, deleteNote, get, load, moveTab, newNote, openNote, save, say, set, show, startNotes, use, type Tab } from './notes';
import { openMenu, Popup } from './Popup';
import './notes.css';

const Glyph = ({ d }: { d: string }) => <svg viewBox="0 0 12 12" className="glyph"><path d={d} /></svg>;

function TabButton({ tab, at, active }: { tab: Tab; at: number; active: boolean }) {
  return (
    <div className="tab" role="tab" aria-selected={active} tabIndex={-1} title={tab.id ?? undefined} draggable
      onDragStart={(e) => e.dataTransfer.setData('tab', tab.key)}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('tab')) e.preventDefault(); }}
      onDrop={(e) => { const key = e.dataTransfer.getData('tab'); if (key && key !== tab.key) { e.preventDefault(); moveTab(key, at); } }}
      onMouseDown={(e) => { if (e.button === 0) void show(tab.key); if (e.button === 1) e.preventDefault(); }}
      onAuxClick={(e) => { if (e.button === 1) void close(tab.key); }}
      onContextMenu={(e) => openMenu(e, [
        { label: 'Close', hint: 'Ctrl+W', act: () => void close(tab.key) },
        { label: 'Close the others', act: () => closeOthers(tab.key) },
        ...(tab.id ? ['line' as const, { label: 'Show in Explorer', act: () => void host.call('notes.reveal', { id: tab.id! }) }, { label: 'Delete the note', danger: true, act: () => void deleteNote(tab.id!) }] : []),
      ])}>
      <span data-state={tab.gone || tab.trouble ? 'failed' : tab.state}>{tab.name || 'New note'}</span>
      <button aria-label="Close" title="Close (Ctrl+W)" onMouseDown={(e) => e.stopPropagation()} onClick={() => void close(tab.key)}><Glyph d="M3 3l6 6M9 3l-6 6" /></button>
    </div>
  );
}

/** A note that is there but can't be read, because another program holds on to it or its drive is asleep. */
function Trouble({ tab }: { tab: Tab }) {
  return <div className="trouble"><p>“{tab.name}” can’t be opened right now: {tab.trouble}.</p><button className="button" onClick={() => void load(tab.key)}>Try again</button></div>;
}

/** What is open for somebody to see. A tab that was closed is still there until its note is saved. */
const inSight = (tabs: Tab[]) => tabs.filter((t) => !t.closing);

function Notes() {
  const look = useStore(themeOf), tabs = use((s) => s.tabs), active = use((s) => s.active), { maximized, onTop } = use((s) => s.window), toast = use((s) => s.toast);
  const [seen, setSeen] = useState<string[]>([]); // an editor is only made once its note is looked at
  useEffect(() => { if (active && !seen.includes(active)) setSeen([...seen, active]); }, [active]);
  useEffect(() => { if (!toast || toast.stays) return; const timer = setTimeout(() => set({ toast: null }), 7000); return () => clearTimeout(timer); }, [toast]);
  useEffect(() => { document.querySelector('.tab[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [active, tabs.length]);

  return (
    <div className="notes" style={themeStyle(look)}>
      <div className="size-top" onPointerDown={() => void host.call('window.size')} />
      <header className="title-bar">
        <button className="home" role="tab" aria-selected={!active} title="All notes (Ctrl+K)" onClick={() => void show(null)}>Notes</button>
        <div className="tab-strip" role="tablist" onWheel={(e) => { e.currentTarget.scrollLeft += e.deltaY; }}>{inSight(tabs).map((tab) => <TabButton key={tab.key} tab={tab} at={tabs.indexOf(tab)} active={tab.key === active} />)}</div>
        <button className="window-button" aria-label="New note" title="New note (Ctrl+N)" onClick={() => newNote(tabs.find((t) => t.key === active)?.folder)}><Glyph d="M6 2v8M2 6h8" /></button>
        <span className="grip" />
        <button className="window-button" aria-label="Stay in front" title="Stay in front of other windows" aria-pressed={onTop} onClick={() => void host.call('window.pin', { on: !onTop })}><Glyph d="M4 1.5h4M4.7 1.5l-.4 4-1.5 2h6.4l-1.5-2-.4-4M6 7.5V11" /></button>
        <button className="window-button" aria-label="Minimise" onClick={() => void host.call('window.minimize')}><Glyph d="M2 6h8" /></button>
        <button className="window-button" aria-label={maximized ? 'Restore' : 'Maximise'} onClick={() => void host.call('window.maximize')}><Glyph d={maximized ? 'M2 4h6v6H2zM4 4V2h6v6H8' : 'M2 2h8v8H2z'} /></button>
        <button className="window-button leave" aria-label="Close" onClick={() => void host.call('window.close')}><Glyph d="M2 2l8 8M10 2l-8 8" /></button>
      </header>
      <main>
        <Library shown={!active} />
        {tabs.filter((t) => t.ready && (seen.includes(t.key) || t.key === active)).map((tab) => <NoteEditor key={tab.key} tab={tab} shown={tab.key === active} />)}
        {tabs.filter((t) => t.key === active && !t.ready && t.trouble).map((tab) => <Trouble key={tab.key} tab={tab} />)}
      </main>
      {toast && <p className="card message" role="status">{toast.text}<button className="button" onClick={() => { set({ toast: null }); toast.act?.(); }}>{toast.label ?? 'OK'}</button></p>}
      <Popup />
    </div>
  );
}

const step = (by: number) => {
  const { tabs, active } = get(), keys = [null, ...inSight(tabs).map((t) => t.key)];
  void show(keys[(keys.indexOf(active) + by + keys.length) % keys.length]);
};
const toSearch = () => { const field = document.getElementById('search') as HTMLInputElement | null; field?.focus(); field?.select(); };

addEventListener('keydown', (e) => {
  const { tabs, active } = get(), key = e.key.toLowerCase();
  if (key === 'f3' && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    return finder.current?.next(e.shiftKey);
  }
  if (!e.ctrlKey || e.altKey) return;
  if (!e.shiftKey && (key === 'n' || key === 't')) newNote(tabs.find((t) => t.key === active)?.folder);
  else if (!e.shiftKey && key === 'w') { if (active) void close(active); }
  else if (key === 'tab') step(e.shiftKey ? -1 : 1);
  else if (!e.shiftKey && /^[1-9]$/.test(key)) void show(inSight(tabs)[Number(key) - 1]?.key ?? active);
  else if (!e.shiftKey && (key === 'k' || key === 'p')) void show(null).then(toSearch);
  else if (!e.shiftKey && key === 'f') { if (active) finder.current?.open(); else toSearch(); }
  else if (!e.shiftKey && key === 's') { if (active) void save(active); }
  else return;
  e.preventDefault();
  e.stopPropagation();
}, true);

// The browser's own menu is only for text.
addEventListener('contextmenu', (e) => { if (!(e.target as HTMLElement).closest('input, textarea, [contenteditable="true"]')) e.preventDefault(); });

/** Text as other programs save it: today's way, or one of the two old ones of Windows. */
async function textFrom(file: Blob): Promise<string> {
  const bytes = await file.arrayBuffer(), [a, b] = new Uint8Array(bytes), read = (as: string, fatal = false) => new TextDecoder(as, { fatal }).decode(bytes);
  if (a === 0xff && b === 0xfe) return read('utf-16le');
  if (a === 0xfe && b === 0xff) return read('utf-16be');
  try { return read('utf-8', true); } catch { return read('windows-1252'); }
}

// Text files dropped on the window become notes.
addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
addEventListener('drop', (e) => {
  const files = [...(e.dataTransfer?.files ?? [])].filter((f) => /\.(md|markdown|txt)$/i.test(f.name));
  if (!files.length) return;
  e.preventDefault();
  void (async () => {
    for (const file of files) {
      const note = await attempt(`“${file.name}” could not be taken over`, async () => host.call('notes.create', { folder: '', name: file.name.replace(/\.\w+$/, '').toWellFormed(), text: (await textFrom(file)).toWellFormed() }));
      if (note) await openNote(note.id);
    }
  })();
}, true);
// The browser would open anything else in the place of the notes.
addEventListener('drop', (e) => {
  if (e.defaultPrevented || !e.dataTransfer?.types.includes('Files')) return;
  e.preventDefault();
  say('Only text files and pictures can be put into a note.');
});

await Promise.all([startNotes(), startStore()]);
createRoot(document.getElementById('root')!).render(<Notes />);
