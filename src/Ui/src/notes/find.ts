// Finds words in a note and marks them there. Nothing in the note itself changes.
import type { Node } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';

/** Where one of them is, and where the paragraph or the code begins that it is in. */
export interface Find { from: number; to: number; block: number }

/** @param each Every word by itself, as in the search of the library. Otherwise all of it has to be there the way it is written. */
export function pattern(text: string, each = false): RegExp | null {
  const parts = (each ? text.split(' ').sort((a, b) => b.length - a.length) : [text]).filter(Boolean);
  return parts.length ? new RegExp(parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll(' ', '[ \\u00a0]')).join('|'), 'giu') : null;
}

export const findInText = (text: string, sought: RegExp): Find[] => Array.from(text.matchAll(sought), (m) => ({ from: m.index, to: m.index + m[0].length, block: 0 }));

/** Paragraphs that did not change are the same objects as before, so only the others are gone through again. */
const seen = new WeakMap<Node, { sought: RegExp; finds: Find[] }>();

export function findIn(doc: Node, sought: RegExp): Find[] {
  const all: Find[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    let known = seen.get(node);
    if (known?.sought !== sought) seen.set(node, known = { sought, finds: findInText(node.textBetween(0, node.content.size, '', '\ufffc'), sought) }); // a picture takes one place, too
    for (const { from, to } of known.finds) all.push({ from: pos + 1 + from, to: pos + 1 + to, block: pos });
    return false;
  });
  return all;
}

/** Where a place in a text is after something else in it has changed. */
export function moved(at: number, before: string, after: string): number {
  if (before === after) return at;
  let same = 0;
  while (same < at && before[same] === after[same]) same++;
  return same < at ? Math.max(same, at + after.length - before.length) : at;
}

// ---- marks --------------------------------------------------------------------------------------------------------------

const range = (from: Text, start: number, to: Text, end: number) => new StaticRange({ startContainer: from, startOffset: start, endContainer: to, endOffset: end });

type Place = StaticRange | undefined;
/** The same places in what is drawn, all of them in one paragraph. While somebody types, it may not be drawn yet. */
function* inBlock(dom: globalThis.Node, block: number, finds: Find[]): Generator<Place> {
  const parts = document.createTreeWalker(dom, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, (n) =>
    !(n instanceof HTMLElement) ? NodeFilter.FILTER_ACCEPT
    : n.matches('br:not(.ProseMirror-trailingBreak), img:not(.ProseMirror-separator)') ? NodeFilter.FILTER_ACCEPT
    : n.contentEditable === 'false' ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP);
  let at = block + 1, i = 0, open: [Text, number] | null = null;
  for (let part = parts.nextNode(); part && i < finds.length; part = parts.nextNode()) {
    if (!(part instanceof Text)) { at++; continue; }
    const end = at + part.data.length;
    for (; i < finds.length; i++) {
      if (!open && finds[i].from < end) open = [part, finds[i].from - at];
      if (!open || finds[i].to > end) break;
      yield range(...open, part, finds[i].to - at);
      open = null;
    }
    at = end;
  }
  for (; i < finds.length; i++) yield undefined;
}

export function* drawn(view: EditorView, finds: Find[]): Generator<Place> {
  for (let i = 0, end = 0; i < finds.length; i = end) {
    while (finds[end]?.block === finds[i].block) end++;
    yield* inBlock(view.nodeDOM(finds[i].block) ?? new Comment(), finds[i].block, finds.slice(i, end));
  }
}
export const drawnInText = (text: Text, finds: Find[]) => finds.map((f) => range(text, f.from, text, f.to));

export function mark(places: Place[], now: Place) {
  const all = new Highlight(), strong = new Highlight(...(now ? [now] : []));
  for (const one of places) if (one && one !== now) all.add(one);
  strong.priority = 1;
  CSS.highlights.set('find', all).set('find-now', strong);
}
export const unmark = () => { for (const name of ['find', 'find-now']) CSS.highlights.delete(name); };

/** Scrolls until it can be seen: the page, and whatever in it is too wide. The bar covers the top a little. */
export function reveal(place: StaticRange, page: HTMLElement) {
  const live = document.createRange();
  live.setStart(place.startContainer, place.startOffset);
  live.setEnd(place.endContainer, place.endOffset);
  for (let box = place.startContainer.parentElement; box; box = box === page ? null : box.parentElement) {
    const at = live.getBoundingClientRect(), shown = box.getBoundingClientRect();
    if (box === page && (at.top < shown.top + 60 || at.bottom > shown.bottom - 24)) box.scrollTop += at.top - shown.top - shown.height / 3;
    if (box.scrollWidth > box.clientWidth && getComputedStyle(box).overflowX === 'auto' && (at.left < shown.left + 12 || at.right > shown.right - 12)) box.scrollLeft += at.left - shown.left - shown.width / 3;
  }
}
