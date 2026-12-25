// The small bar that finds words in a note, whether that shows as it is read or as it is written.
import type { Editor } from '@tiptap/core';
import { TextSelection, type Transaction } from '@tiptap/pm/state';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { drawn, drawnInText, findIn, findInText, mark, moved, pattern, reveal, unmark, type Find } from './find';
import { found, type Tab } from './notes';

/** The bar of the note in front, for the keys that work wherever the cursor is. */
export const finder: { current: { open: () => void; next: (back: boolean) => void; close: () => void } | null } = { current: null };

/** Nobody looks at more at once, and all of them would slow down the typing. */
const MARKED = 2000;

interface Props {
  tab: Tab;
  shown: boolean;
  /** Missing if the note can only be shown as it is written. */
  editor: Editor | null;
  /** The Markdown itself and where it is edited, while that is shown instead. */
  source: string | null;
  area: HTMLTextAreaElement | null;
  page: RefObject<HTMLElement | null>;
}

export function FindBar({ tab, shown, editor, source, area, page }: Props) {
  const [sought, setSought] = useState<{ text: string; each?: boolean } | null>(null), [count, setCount] = useState({ now: 0, all: 0 });
  const regex = useMemo(() => sought && pattern(sought.text, sought.each), [sought]);
  const field = useRef<HTMLInputElement>(null), mirror = useRef<HTMLPreElement>(null);
  /** What was found, which of it is the current one, and where in the note (the text of it, or null) the search goes on. The wishes are for the next time it is drawn. */
  const my = useRef({ finds: [] as Find[], now: 0, at: 0, in: null as string | null, last: '', stale: false, go: false, type: false }).current;

  const ask = (text: string, each = false) => { my.go = my.type = true; setSought({ text, each }); };
  const all = (words: RegExp) => (source !== null ? findInText(source, words) : editor ? findIn(editor.state.doc, words) : []);

  const paint = () => {
    const first = Math.max(0, my.now - MARKED / 2), some = my.finds.slice(first, first + MARKED), text = mirror.current?.firstChild;
    const ranges = source === null ? [...drawn(editor!.view, some)] : text ? drawnInText(text as Text, some) : [], now = ranges[my.now - first];
    mark(ranges, now);
    if (now && my.go) reveal(now, page.current!);
    if (now || !my.finds.length) my.go = false;
    setCount({ now: my.now + 1, all: my.finds.length });
  };
  const look = () => {
    my.finds = regex ? all(regex) : [];
    if (source !== null && my.in !== null) my.at = moved(my.at, my.in, source);
    if ((source === null) === (my.in === null)) my.now = Math.max(0, my.finds.findIndex((f) => f.from >= my.at)); // after the last one it starts again
    else [my.now, my.at] = [Math.min(my.now, Math.max(0, my.finds.length - 1)), my.finds[my.now]?.from ?? 0]; // the same one, now that the note is shown the other way
    [my.in, my.stale] = [source, false];
    paint();
  };

  // The marks go along with every change in the note, before that is drawn.
  useLayoutEffect(() => {
    if (!sought || !shown) return;
    if (my.type) { field.current!.focus(); field.current!.select(); my.type = false; }
    look();
    if (source !== null) return unmark;
    let frame = 0;
    const changed = ({ transaction }: { transaction: Transaction }) => {
      [my.at, my.stale] = [transaction.mapping.map(my.at), true];
      frame ||= requestAnimationFrame(() => { frame = 0; look(); });
    };
    editor!.on('transaction', changed);
    return () => { cancelAnimationFrame(frame); editor!.off('transaction', changed); unmark(); };
  }, [sought, shown, source, area, editor]);

  /** The cursor, if it is in the note at the moment. */
  const cursor = () => (area ? (document.activeElement === area ? { from: area.selectionStart, to: area.selectionEnd } : null) : editor?.view.hasFocus() ? editor.state.selection : null);
  const select = (find?: Find) => {
    if (area) {
      area.focus({ preventScroll: true });
      if (find) area.setSelectionRange(find.from, find.to);
    } else if (editor) {
      const { view, state } = editor;
      if (find) view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, find.from, find.to)));
      view.focus();
    }
  };

  const open = () => {
    const here = cursor(), { from, to } = here ?? (area ? { from: area.selectionStart, to: area.selectionEnd } : editor?.state.selection ?? { from: 0, to: 0 });
    if (here || !sought) [my.at, my.in] = [from, source];
    const picked = here && (area ? area.value.slice(from, to) : editor!.state.doc.textBetween(from, to, '\n', '\n'));
    if (picked && picked.length < 200 && !picked.includes('\n')) ask(picked);
    else ask(sought?.text ?? my.last, sought?.each);
  };
  const next = (back: boolean) => {
    if (!sought) return open();
    if (my.stale) look(); // something was typed right before
    const { finds } = my, here = cursor();
    if (!finds.length) return;
    const at = !here ? my.now + (back ? -1 : 1) : back ? finds.findLastIndex((f) => f.to <= here.from) : finds.findIndex((f) => f.from >= here.to);
    my.now = here && at < 0 && !back ? 0 : (at + finds.length) % finds.length;
    my.at = finds[my.now].from;
    my.go = true;
    paint();
    if (here) select(finds[my.now]);
  };
  const close = () => {
    if (!sought) return;
    if (my.stale) look();
    my.last = sought.text;
    setSought(null);
    if (!cursor()) select(my.finds[my.now]);
  };

  useLayoutEffect(() => {
    if (!shown) return;
    const mine = finder.current = { open, next, close };
    return () => { if (finder.current === mine) finder.current = null; };
  });

  // Whoever comes from the search of the library wants to see where the words are. They may only be in the name, though.
  useEffect(() => {
    if (!tab.sought || !shown) return;
    const words = pattern(tab.sought, true);
    found(tab.key);
    [my.at, my.in] = [0, source];
    if (words && all(words).length) ask(tab.sought.trim(), true);
    else { setSought(null); select(); }
  }, [tab.sought, shown]);

  const button = (label: string, keys: string, act: () => void, d: string) => (
    <button className="tool" aria-label={label} title={`${label} (${keys})`} onMouseDown={(e) => e.preventDefault()} onClick={act}><svg viewBox="0 0 12 12" className="glyph"><path d={d} /></svg></button>
  );
  return sought && (
    <>
      <div className="card find" role="search" onKeyDown={(e) => {
        if (e.key === 'Escape') close();
        else if (e.key === 'Enter' && e.target === field.current && !e.nativeEvent.isComposing) next(e.shiftKey);
        else return;
        e.preventDefault();
      }}>
        <input ref={field} className="field" aria-label="Find in this note" placeholder="Find in this note" spellCheck={false} value={sought.text} onChange={(e) => { my.go = true; setSought({ text: e.target.value }); }} />
        <span role="status">{!regex ? '' : count.all ? `${count.now} of ${count.all}` : 'Nothing found'}</span>
        {button('Previous', 'Shift+Enter', () => next(true), 'M2.5 7.5 6 4l3.5 3.5')}
        {button('Next', 'Enter', () => next(false), 'M2.5 4.5 6 8l3.5-3.5')}
        {button('Close', 'Esc', close, 'M3 3l6 6M9 3l-6 6')}
      </div>
      {area && createPortal(<pre ref={mirror} className="source mirror" aria-hidden>{source}</pre>, area.parentElement!)}
    </>
  );
}
