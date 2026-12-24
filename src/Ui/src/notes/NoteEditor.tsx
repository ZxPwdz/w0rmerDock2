// One open note: its name, what is written in it, and the buttons that format it.
import { Editor, getSchema } from '@tiptap/core';
import { Placeholder } from '@tiptap/extensions';
import { Slice, type Node } from '@tiptap/pm/model';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { host } from '../bridge/host';
import { known, looksLikeCode, looksLikeMarkdown } from '../markdown/code';
import { parse, serialize } from '../markdown/document';
import { pictureIn } from '../markdown/html';
import { Image, kit } from '../markdown/schema';
import { CodeBlock } from './codeBlock';
import { attach, get, moveNote, nameFrom, nameTab, openNote, save, say, textOf, touched, use, type Tab } from './notes';

const OUTSIDE = 'outside'; // marks a change nobody typed here

function follow(href: string, folder: string) {
  if (/^(https?|mailto):/i.test(href)) return void host.call('link.open', { url: href });
  const path = [...(folder ? folder.split('/') : []), ...decodeURI(href).split('#')[0].split('/')].reduce<string[]>((all, part) =>
    part === '..' ? all.slice(0, -1) : part === '.' || !part ? all : [...all, part], []).join('/');
  const note = get().library.notes.find((n) => n.id === path || n.id === `${path}.md`);
  if (note) void openNote(note.id);
  else say(`There is no note “${href}”.`);
}

const base64 = (file: Blob) => new Promise<string>((done) => {
  const reader = new FileReader();
  reader.onload = () => done(String(reader.result).split(',')[1]);
  reader.readAsDataURL(file);
});
const isPicture = (file: File) => /^image\/(png|jpeg|gif|webp)$/.test(file.type);

async function addPicture(editor: Editor, file: File, at?: number) {
  try {
    const src = await host.call('notes.picture', { data: await base64(file), type: file.type });
    editor.chain().focus().insertContentAt(at ?? editor.state.selection.from, { type: 'image', attrs: { src, alt: '' } }).run();
  } catch (e) { say(`The picture could not be added: ${e instanceof Error ? e.message : e}`); }
}

/** Code becomes a code block and Markdown what it stands for, wherever they were copied. Anything else is left to the editor. */
function paste(editor: Editor, data: DataTransfer): boolean {
  const text = data.getData('text/plain').replaceAll('\r\n', '\n'), html = data.getData('text/html'), studio = data.getData('vscode-editor-data');
  const picture = [...data.files].find(isPicture);
  if (picture && !text) { void addPicture(editor, picture); return true; }
  const { state, view, schema } = editor;
  if (!text.trim() || state.selection.$from.parent.type.spec.code) return false;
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

function make(element: HTMLElement, tab: () => Tab): Editor {
  const extensions = [
    ...kit({ codeBlock: CodeBlock, image: Image.configure({ find: (src: string) => pictureIn(tab().folder)(src) }) }),
    Placeholder.configure({ placeholder: 'Write something…' }),
  ];
  let plain = false; // Ctrl+Shift+V
  const editor = new Editor({
    element, extensions,
    content: parse(textOf(tab().key), getSchema(extensions)).toJSON(),
    editorProps: {
      attributes: { class: 'md writing', spellcheck: 'true' },
      handleKeyDown: (_, e) => { plain = e.shiftKey; return false; },
      handlePaste: (_, e) => !plain && !!e.clipboardData && paste(editor, e.clipboardData),
      handleDrop: (view, e, _slice, moved) => {
        const picture = !moved && [...(e.dataTransfer?.files ?? [])].find(isPicture);
        if (!picture) return false;
        void addPicture(editor, picture, view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos);
        return true;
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

export function NoteEditor({ tab, shown }: { tab: Tab; shown: boolean }) {
  const box = useRef<HTMLDivElement>(null), title = useRef<HTMLInputElement>(null), now = useRef(tab), written = useRef<string | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [source, setSource] = useState<string | null>(null);
  now.current = tab;

  useEffect(() => {
    const made = make(box.current!, () => now.current);
    attach(now.current.key, {
      read: () => written.current ?? serialize(made.state.doc),
      show: (text) => { if (written.current !== null) setSource((written.current = text)); replace(made, text, true); },
      onFirstLine: () => made.isFocused && made.state.selection.$from.index(0) === 0,
    });
    setEditor(made);
    return () => { attach(now.current.key, undefined); made.destroy(); };
  }, []);

  useEffect(() => { if (shown && editor) editor.commands.focus(); }, [shown, editor]);

  const swap = () => {
    if (!editor) return;
    if (source === null) setSource((written.current = serialize(editor.state.doc)));
    else { written.current = null; setSource(null); replace(editor, source, false); editor.commands.focus(); }
  };

  const suggestion = useWords(editor, source);
  return (
    <div className="note" hidden={!shown}>
      {editor && <Toolbar editor={editor} source={source !== null} swap={swap} />}
      <div className="page" onMouseDown={(e) => { if (e.target === e.currentTarget && source === null) { e.preventDefault(); editor?.commands.focus('end'); } }}>
        <input ref={title} key={`${tab.named}${tab.name}`} className="note-title" aria-label="Name of the note" spellCheck={false} maxLength={80}
          defaultValue={tab.named ? tab.name : ''} placeholder={suggestion.name || 'New note'}
          onBlur={(e) => void nameTab(tab.key, e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); editor?.commands.focus('start'); } }} />
        <div ref={box} hidden={source !== null} />
        {source !== null && <textarea className="source" aria-label="Markdown" autoFocus spellCheck={false} value={source}
          onChange={(e) => { setSource((written.current = e.target.value)); touched(tab.key); }} onBlur={() => void save(tab.key)} />}
      </div>
      <footer className="status">
        <span data-state={tab.state}>{tab.state === 'saved' ? (tab.id ? 'Saved' : 'Empty') : tab.state === 'typing' ? 'Saving…' : 'Not saved'}</span>
        <span>{suggestion.words} {suggestion.words === 1 ? 'word' : 'words'}</span>
        <FolderPick tab={tab} />
      </footer>
    </div>
  );
}

/** How much is in the note, and what it would be called. Counted when the typing stops for a moment. */
function useWords(editor: Editor | null, source: string | null) {
  const [found, setFound] = useState({ words: 0, name: '' });
  useEffect(() => {
    if (!editor) return;
    let timer = 0;
    const count = () => {
      const text = source ?? editor.state.doc.textBetween(0, editor.state.doc.content.size, '\n', ' ');
      setFound({ words: text.match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu)?.length ?? 0, name: nameFrom(text) });
    };
    const soon = () => { clearTimeout(timer); timer = window.setTimeout(count, 250); };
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
