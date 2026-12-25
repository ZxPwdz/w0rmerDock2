// One open note: its name, what is written in it, and the buttons that format it.
import { Editor } from '@tiptap/core';
import { Placeholder } from '@tiptap/extensions';
import { Slice, type Node } from '@tiptap/pm/model';
import { Selection } from '@tiptap/pm/state';
import { memo, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { host } from '../bridge/host';
import { known, looksLikeCode, looksLikeMarkdown } from '../markdown/code';
import { faithful, parse, serialize } from '../markdown/document';
import { pictureIn } from '../markdown/html';
import { Image, kit } from '../markdown/schema';
import { CodeBlock } from './codeBlock';
import { moved } from './find';
import { FindBar, finder } from './FindBar';
import { attach, get, moveNote, nameFrom, nameTab, openNote, reason, save, say, textOf, touched, use, type Tab } from './notes';

const OUTSIDE = 'outside'; // marks a change nobody typed here

function follow(href: string, folder: string) {
  if (/^(https?|mailto):/i.test(href)) return void host.call('link.open', { url: href });
  let to = href;
  try { to = decodeURI(href); } catch { /* a "%" that is part of the name */ }
  const path = [...(folder ? folder.split('/') : []), ...to.split('#')[0].split('/')].reduce<string[]>((all, part) =>
    part === '..' ? all.slice(0, -1) : part === '.' || !part ? all : [...all, part], []).join('/');
  const note = get().library.notes.find((n) => n.id === path || n.id === `${path}.md`);
  if (note) void openNote(note.id);
  else say(`There is no note “${href}”.`);
}

const base64 = (file: Blob) => new Promise<string>((done, failed) => {
  const reader = new FileReader();
  reader.onload = () => done(String(reader.result).split(',')[1]);
  reader.onerror = () => failed(reader.error);
  reader.readAsDataURL(file);
});
const picturesIn = (data: DataTransfer | null) => [...(data?.files ?? [])].filter((f) => /^image\/(png|jpeg|gif|webp)$/.test(f.type));

async function addPictures(editor: Editor, files: File[], at?: number) {
  for (const file of files) {
    try {
      const src = await host.call('notes.picture', { data: await base64(file), type: file.type }), { state, view } = editor, { tr } = state;
      const place = at === undefined ? state.selection.$to : state.doc.resolve(Math.min(at, state.doc.content.size));
      const code = place.parent.type.spec.code, after = code ? place.after() : place.pos; // there is no room for a picture in code
      view.dispatch(tr.replaceRangeWith(after, after, state.schema.nodes.image.create({ src, alt: '' })).scrollIntoView());
      if (code || at !== undefined) at = tr.mapping.map(after);
    } catch (e) { return say(`The picture could not be added: ${reason(e)}.`); }
  }
  editor.view.focus();
}

/** Code becomes a code block and Markdown what it stands for, wherever they were copied. Anything else is left to the editor. */
function paste(editor: Editor, data: DataTransfer): boolean {
  const text = data.getData('text/plain').replaceAll('\r\n', '\n'), html = data.getData('text/html'), studio = data.getData('vscode-editor-data');
  const pictures = picturesIn(data);
  if (pictures.length && !text) { void addPictures(editor, pictures); return true; }
  const { state, view, schema } = editor;
  if (!text.trim() || state.selection.$from.parent.type.spec.code || editor.isActive('table')) return false; // a cell only holds lines of text
  const written = /<(p|h\d|li|table)\b/i.test(html);
  if (text.includes('\n') && !written && (studio || looksLikeCode(text))) {
    let language: string | null = null;
    try { language = known(JSON.parse(studio).mode); } catch { /* it did not come from an editor that says so */ }
    const code = schema.nodes.codeBlock.create({ language: language === 'plaintext' ? null : language }, schema.text(text.replace(/\n+$/, '')));
    view.dispatch(state.tr.replaceSelectionWith(code).scrollIntoView());
    return true;
  }
  if (html || !looksLikeMarkdown(text)) return false;
  view.dispatch(state.tr.replaceSelection(Slice.maxOpen(parse(text, schema).content)).scrollIntoView());
  return true;
}

function make(element: HTMLElement, text: string, tab: () => Tab): Editor {
  const editor: Editor = new Editor({
    element,
    extensions: [
      ...kit({ codeBlock: CodeBlock, image: Image.configure({ find: (src: string) => pictureIn(tab().folder)(src) }) }),
      Placeholder.configure({ placeholder: 'Write something…' }),
    ],
    // The document itself: anything else would only be read once more, and shown as an empty note if that went wrong.
    onBeforeCreate: ({ editor }) => { editor.options.content = parse(text, editor.schema) as never; },
    editorProps: {
      attributes: { class: 'md writing', spellcheck: 'true' },
      handlePaste: (_, e, _slice, plain) => !plain && !!e.clipboardData && paste(editor, e.clipboardData),
      handleDrop: (view, e, _slice, within) => {
        const pictures = within ? [] : picturesIn(e.dataTransfer);
        if (pictures.length) void addPictures(editor, pictures, view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos);
        return pictures.length > 0;
      },
      handleClick: (_, _pos, e) => {
        const link = e.ctrlKey && (e.target as HTMLElement).closest('a');
        if (link) follow(link.getAttribute('href') ?? '', tab().folder);
        return !!link;
      },
      // What is copied is Markdown for other programs, unless it is just a piece of text or code.
      clipboardTextSerializer: ({ content }) => {
        const only = content.childCount === 1 && content.firstChild!.isTextblock;
        try { return only ? content.firstChild!.textBetween(0, content.firstChild!.content.size, '\n', '\n') : serialize(editor.schema.topNodeType.createChecked(null, content)).trimEnd(); }
        catch { return content.textBetween(0, content.size, '\n', '\n'); }
      },
    },
    onUpdate: ({ transaction }) => { if (!transaction.getMeta(OUTSIDE)) touched(tab().key); },
    onBlur: () => void save(tab().key),
  });
  return editor;
}

/** Puts another text in the place of this one. What is the same stays as it is, the cursor included. */
function replace(editor: Editor, text: string, outside: boolean) {
  const { state, view } = editor, now: Node = parse(text, editor.schema), from = state.doc.content.findDiffStart(now.content);
  if (from === null) return;
  let { a, b } = state.doc.content.findDiffEnd(now.content)!;
  const overlap = from - Math.min(a, b);
  if (overlap > 0) { a += overlap; b += overlap; }
  const tr = state.tr.replace(from, a, now.slice(from, b));
  view.dispatch(outside ? tr.setMeta(OUTSIDE, true).setMeta('addToHistory', false) : tr);
}

/** Whether the text before the cursor is all in the first line that says something. */
const isFirstLine = (before: string) => !before.trimStart().includes('\n');

export const NoteEditor = memo(function NoteEditor({ tab, shown }: { tab: Tab; shown: boolean }) {
  const page = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null), latest = useRef(tab), written = useRef<string | null>(null), write = useRef<(doc: Node) => string>(serialize);
  const [editor, setEditor] = useState<Editor | null>(null), [area, setArea] = useState<HTMLTextAreaElement | null>(null);
  /** The Markdown itself, while that is shown. "written" always is the same, without waiting for the next time it is drawn. */
  const [source, setSource] = useState<string | null>(null), [typed, setTyped] = useState<string | null>(null);
  const asSource = source !== null;
  latest.current = tab;
  const setWritten = (text: string | null) => { written.current = text; setSource(text); };

  useEffect(() => {
    const { key } = latest.current, text = textOf(key);
    let made: Editor | undefined;
    try {
      made = make(box.current!, text, () => latest.current);
      write.current = faithful(text, made.state.doc);
      setEditor(made);
    } catch { setWritten(text); } // it can still be read and changed as it is written
    const field = () => page.current?.querySelector('textarea');
    attach(key, {
      read: () => written.current ?? write.current(made!.state.doc),
      show: (now) => {
        const before = written.current, [from, to] = [field()?.selectionStart ?? 0, field()?.selectionEnd ?? 0];
        if (made) {
          replace(made, now, true);
          write.current = faithful(now, made.state.doc);
        }
        if (before === null) return;
        flushSync(() => setWritten(now));
        field()?.setSelectionRange(moved(from, before, now), moved(to, before, now));
      },
      onFirstLine: () => {
        const area = field();
        if (area) return document.activeElement === area && isFirstLine(area.value.slice(0, area.selectionStart));
        return !!made?.view.hasFocus() && made.state.selection.from < 400 && isFirstLine(made.state.doc.textBetween(0, made.state.selection.from, '\n', ' '));
      },
    });
    return () => { attach(key, undefined); made?.destroy(); };
  }, []);

  /** Gives the cursor to the note: where it was, or at one of its ends. */
  const focus = (at?: 'start' | 'end') => {
    if (area) {
      area.focus({ preventScroll: true });
      if (at) area.setSelectionRange(...(at === 'start' ? [0, 0] as const : [area.value.length, area.value.length] as const));
    } else if (editor) {
      const { state, view } = editor;
      if (at) view.dispatch(state.tr.setSelection(at === 'start' ? Selection.atStart(state.doc) : Selection.atEnd(state.doc)).scrollIntoView());
      view.focus();
    }
  };
  // Whoever comes from the search gets the bar for that instead.
  useEffect(() => { if (shown && !tab.sought) focus(); }, [shown, editor, area]);

  const swap = () => {
    if (!editor) return;
    if (!asSource) return setWritten(write.current(editor.state.doc));
    try { replace(editor, source, false); }
    catch { return say('This note can only be shown as it is written.'); }
    write.current = faithful(source, editor.state.doc);
    setWritten(null);
  };

  const suggestion = useWords(editor, source);
  return (
    <div className="note" hidden={!shown}>
      {editor ? <Toolbar editor={editor} source={asSource} swap={swap} /> : asSource && <p className="tools">This note can only be shown as it is written.</p>}
      <div className="page" ref={page}
        onMouseDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); focus('end'); } }}
        onDrop={(e) => { const pictures = picturesIn(e.dataTransfer); if (editor && !asSource && pictures.length && !e.isDefaultPrevented()) { e.preventDefault(); void addPictures(editor, pictures); } }}
        onKeyDown={(e) => { if (e.key === 'Escape') finder.current?.close(); }}>
        <input className="note-title" aria-label="Name of the note" spellCheck={false} maxLength={80} value={typed ?? (tab.named ? tab.name : '')} placeholder={suggestion.name || 'New note'}
          onChange={(e) => setTyped(e.target.value)}
          onBlur={() => { if (typed !== null) nameTab(tab.key, typed); setTyped(null); }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') flushSync(() => setTyped(null)); // as it was
            else if (e.key !== 'Enter' && e.key !== 'ArrowDown') return;
            e.preventDefault();
            focus('start');
          }} />
        <div ref={box} hidden={asSource} />
        {asSource && <div className="source-box"><textarea ref={setArea} className="source" aria-label="Markdown" spellCheck={false} value={source}
          onChange={(e) => { setWritten(e.target.value); touched(tab.key); }} onBlur={() => void save(tab.key)} /></div>}
      </div>
      {(editor || asSource) && <FindBar tab={tab} shown={shown} editor={editor} source={source} area={area} page={page} />}
      <footer className="status">
        <span data-state={tab.gone ? 'failed' : tab.state}>{tab.state === 'typing' ? 'Saving…' : tab.state === 'failed' ? 'Not saved' : tab.gone ? 'Its file is gone' : tab.id ? 'Saved' : 'Empty'}</span>
        <span>{suggestion.words} {suggestion.words === 1 ? 'word' : 'words'}</span>
        <FolderPick tab={tab} />
      </footer>
    </div>
  );
});

const wordsIn = (text: string) => text.match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu)?.length ?? 0;
const textIn = (node: Node) => node.textBetween(0, node.content.size, '\n', (part) => (part.type.name === 'hardBreak' ? '\n' : ' '));
/** Most of a long note is as it was, so only what is new is counted. */
const counted = new WeakMap<Node, number>();

function describe(doc: Node) {
  let words = 0, start = '';
  doc.forEach((node) => {
    let here = counted.get(node);
    if (here === undefined) counted.set(node, here = wordsIn(textIn(node)));
    words += here;
    if (start.length < 1000) start += `${textIn(node)}\n`;
  });
  return { words, name: nameFrom(start) };
}

/** How much is in the note, and what it would be called. Counted when the typing stops for a moment. */
function useWords(editor: Editor | null, source: string | null) {
  const [found, setFound] = useState({ words: 0, name: '' });
  useEffect(() => {
    if (source !== null) {
      const timer = setTimeout(() => setFound({ words: wordsIn(source), name: nameFrom(source) }), 250);
      return () => clearTimeout(timer);
    }
    if (!editor) return;
    let timer = 0;
    const count = () => setFound(describe(editor.state.doc)), soon = () => { clearTimeout(timer); timer = window.setTimeout(count, 250); };
    count();
    editor.on('update', soon);
    return () => { clearTimeout(timer); editor.off('update', soon); };
  }, [editor, source]);
  return found;
}

function FolderPick({ tab }: { tab: Tab }) {
  const folders = use((s) => s.library.folders);
  if (!tab.id || !folders.length) return null;
  return (
    <select aria-label="Folder" value={tab.folder} onChange={(e) => void moveNote(tab.id!, e.target.value)}>
      <option value="">No folder</option>
      {folders.map((f) => <option key={f}>{f}</option>)}
    </select>
  );
}

// ---- the buttons ----------------------------------------------------------------------------------------------------------

const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 20 20" className="icon"><path d={d} /></svg>;
const icons = {
  bullets: 'M8 5h9M8 10h9M8 15h9M3.5 5h.01M3.5 10h.01M3.5 15h.01', numbers: 'M9 5h8M9 10h8M9 15h8M3 3.5l1.5-.8V7.5M2.8 12.2c.4-1 2.4-1 2.4.3 0 1-2.4 1.8-2.4 3h2.6',
  tasks: 'M10 5h7M10 14h7M2.5 5l1.7 1.7L7.5 3M2.5 14l1.7 1.7L7.5 12', quote: 'M4 4v12M8 6h9M8 10h9M8 14h6', block: 'M7 6 3 10l4 4M13 6l4 4-4 4', table: 'M3 4h14v12H3zM3 8.5h14M10 4v12',
  line: 'M3 10h14', link: 'M8.5 11.5a3 3 0 0 0 4.3 0l2.7-2.7a3 3 0 0 0-4.3-4.3l-1 1M11.5 8.5a3 3 0 0 0-4.3 0l-2.7 2.7a3 3 0 0 0 4.3 4.3l1-1', source: 'M2.5 5h15v10h-15zM5.5 12.5v-5l2 2.5 2-2.5v5M13.5 7.5v5M11.8 11l1.7 1.7 1.7-1.7',
};

const styles: [name: string, level: number][] = [['Text', 0], ['Heading 1', 1], ['Heading 2', 2], ['Heading 3', 3]];

function Toolbar({ editor, source, swap }: { editor: Editor; source: boolean; swap: () => void }) {
  const is = (name: string, attrs?: object) => editor.isActive(name, attrs);
  // Only drawn again when a button would look different.
  useSyncExternalStore(
    (listener) => { editor.on('transaction', listener); return () => void editor.off('transaction', listener); },
    () => ['bold', 'italic', 'strike', 'code', 'link', 'bulletList', 'orderedList', 'taskList', 'blockquote', 'codeBlock', 'table'].map((n) => (is(n) ? 1 : 0)).join('') + (editor.getAttributes('heading').level ?? 0));
  const [linking, setLinking] = useState<string | null>(null);
  const go = () => editor.chain().focus();
  const button = (label: string, keys: string, on: boolean, act: () => void, face: ReactNode) => (
    <button key={label} className="tool" title={keys ? `${label} (${keys})` : label} aria-label={label} aria-pressed={on} disabled={source} onMouseDown={(e) => e.preventDefault()} onClick={act}>{face}</button>
  );
  const level = styles.find(([, l]) => l && is('heading', { level: l }))?.[1] ?? 0;
  const setLink = (href: string) => {
    const url = href.trim(), full = !url || /^([a-z]+:|\.{0,2}\/)|\.md$/i.test(url) ? url : `https://${url}`;
    setLinking(null);
    if (!full) go().extendMarkRange('link').unsetLink().run();
    else if (editor.state.selection.empty && !is('link')) go().insertContent({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href: full } }] }).run();
    else go().extendMarkRange('link').setLink({ href: full }).run();
  };

  return (
    <div className="tools" role="toolbar" aria-label="Formatting">
      <select aria-label="Style" value={level} disabled={source} onChange={(e) => { const l = Number(e.target.value); (l ? go().setHeading({ level: l as 1 }) : go().setParagraph()).run(); }}>
        {styles.map(([name, l]) => <option key={l} value={l}>{name}</option>)}
      </select>
      <i />
      {button('Bold', 'Ctrl+B', is('bold'), () => go().toggleBold().run(), <b>B</b>)}
      {button('Italic', 'Ctrl+I', is('italic'), () => go().toggleItalic().run(), <em>I</em>)}
      {button('Strike through', 'Ctrl+Shift+S', is('strike'), () => go().toggleStrike().run(), <s>S</s>)}
      {button('Code in a line', 'Ctrl+E', is('code'), () => go().toggleCode().run(), <code>{'`a`'}</code>)}
      {button('Link', 'Ctrl+click opens it', is('link'), () => setLinking(editor.getAttributes('link').href ?? ''), <Icon d={icons.link} />)}
      <i />
      {button('List', 'Ctrl+Shift+8', is('bulletList'), () => go().toggleBulletList().run(), <Icon d={icons.bullets} />)}
      {button('Numbered list', 'Ctrl+Shift+7', is('orderedList'), () => go().toggleOrderedList().run(), <Icon d={icons.numbers} />)}
      {button('To-do list', 'Ctrl+Shift+9', is('taskList'), () => go().toggleTaskList().run(), <Icon d={icons.tasks} />)}
      {button('Quote', 'Ctrl+Shift+B', is('blockquote'), () => go().toggleBlockquote().run(), <Icon d={icons.quote} />)}
      <i />
      {button('Code block', 'Ctrl+Alt+C', is('codeBlock'), () => go().toggleCodeBlock().run(), <Icon d={icons.block} />)}
      {button('Table', '', is('table'), () => { if (!is('table')) go().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); }, <Icon d={icons.table} />)}
      {button('Line', '', false, () => go().setHorizontalRule().run(), <Icon d={icons.line} />)}
      {is('table') && !source && (
        <span className="table-tools">
          {button('Add a row', '', false, () => go().addRowAfter().run(), '+ Row')}
          {button('Add a column', '', false, () => go().addColumnAfter().run(), '+ Column')}
          {button('Delete the row', '', false, () => go().deleteRow().run(), '− Row')}
          {button('Delete the column', '', false, () => go().deleteColumn().run(), '− Column')}
          {button('Delete the table', '', false, () => go().deleteTable().run(), 'Delete table')}
        </span>
      )}
      <span className="fill" />
      <button className="tool" title="Show the Markdown itself" aria-label="Markdown" aria-pressed={source} onClick={swap}><Icon d={icons.source} /></button>
      {linking !== null && (
        <form className="card link-card" onSubmit={(e) => { e.preventDefault(); setLink(String(new FormData(e.currentTarget).get('url'))); }}
          onKeyDown={(e) => { if (e.key === 'Escape') { setLinking(null); editor.commands.focus(); } }}>
          <input name="url" className="field" aria-label="Address" autoFocus defaultValue={linking} placeholder="https://…" spellCheck={false} />
          <button className="button main">OK</button>
          {linking && <button type="button" className="button" onClick={() => setLink('')}>Remove</button>}
        </form>
      )}
    </div>
  );
}
