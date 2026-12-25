// Code in a note: coloured while it is typed, in the language somebody chose or, as long as nobody did, in the one it looks
// like. That guess is only shown, never saved.
import { CodeBlock as Plain } from '@tiptap/extension-code-block';
import type { Node, Schema } from '@tiptap/pm/model';
import { Plugin, PluginKey, type Transaction } from '@tiptap/pm/state';
import { Mapping, StepMap } from '@tiptap/pm/transform';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { colour, detect, known, languages, nameOf } from '../markdown/code';

/** "late" says that its colours are those of an earlier text. */
interface Block { pos: number; node: Node; guess: string; late: boolean }
interface Colours { blocks: Block[]; set: DecorationSet }

const key = new PluginKey<Colours>('colours');
/** The typing has stopped when nothing came for this long. */
const LATER = 450;
/** Up to this length, code is coloured anew with every letter. Beyond it that would hold up the typing, so the colours only move along until it stops. */
const SHORT = 4000;

function paint({ node, pos, guess }: Block): Decoration[] {
  let at = pos + 1;
  const pieces = colour(node.textContent, node.attrs.language ? known(node.attrs.language) ?? 'plaintext' : guess);
  return [Decoration.node(pos, pos + node.nodeSize, {}, { guess }), ...pieces.flatMap(({ text, look }) => {
    const start = at;
    at += text.length;
    return look ? [Decoration.inline(start, at, { class: look })] : [];
  })];
}

/** Takes away the colours of a block, as if all of its text was new. */
const wiped = (set: DecorationSet, doc: Node, { pos, node }: Block) => set.map(new Mapping([new StepMap([pos, node.nodeSize, node.nodeSize])]), doc);

function look(doc: Node, old?: Colours, tr?: Transaction): Colours {
  const guesses = tr?.getMeta(key) as Map<Node, string> | undefined, blocks: Block[] = [], fresh: Block[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== 'codeBlock') return !node.isTextblock;
    const here = old?.blocks.filter((b) => tr!.mapping.map(b.pos) === pos), before = here?.find((b) => b.node === node) ?? here?.at(-1);
    const block = { node, pos, guess: guesses?.get(node) ?? before?.guess ?? (node.attrs.language ? '' : detect(node.textContent)), late: false };
    const same = before?.guess === block.guess && before.node.attrs.language === node.attrs.language;
    if (same && !guesses && (before.node === node ? before.late : node.content.size > SHORT)) block.late = true;
    else if (!same || before.node !== node || before.late) fresh.push(block);
    blocks.push(block);
    return false;
  });
  const colours = fresh.flatMap(paint);
  if (!old || !tr) return { blocks, set: DecorationSet.create(doc, colours) };
  const kept = fresh.reduce((set, block) => wiped(set, doc, block), old.set.map(tr.mapping, doc));
  return { blocks, set: colours.length ? kept.add(doc, colours) : kept };
}

/** What can wait until the typing stops: the colours of long code, and another look at what language it might be. */
class Later {
  private timer = 0;
  private seen = new WeakSet<Node>();
  constructor(private readonly view: EditorView) { this.update(); }

  private get open() { return key.getState(this.view.state)!.blocks.filter((b) => b.late || (!b.node.attrs.language && !this.seen.has(b.node))); }

  update() {
    if (!this.open.length) return;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      const { open } = this, better = new Map<Node, string>();
      for (const { node, guess } of open) {
        if (node.attrs.language || this.seen.has(node)) continue;
        this.seen.add(node);
        const now = detect(node.textContent);
        if (now !== guess) better.set(node, now);
      }
      if (better.size || open.some((b) => b.late)) this.view.dispatch(this.view.state.tr.setMeta(key, better).setMeta('addToHistory', false));
    }, LATER);
  }

  destroy() { clearTimeout(this.timer); }
}

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
  const made = document.createElement(tag);
  if (className) made.className = className;
  if (text) made.textContent = text;
  return made;
};

/**
 * Drawing a text in colours cuts off one piece after the other, and the editor library makes a copy of all the rest each time. For
 * a thousand lines of code that takes a third of a second with every letter. Long pieces are no copies any more.
 */
function cutWithoutCopies(schema: Schema) {
  const text = Object.getPrototypeOf(schema.text(' ')) as Node, { cut } = text;
  if (cut.name === 'quickCut') return;
  text.cut = function quickCut(this: Node, from = 0, to = this.text!.length) {
    return to - from < 1000 || to - from === this.text!.length ? cut.call(this, from, to) : this.type.schema.text(this.text!.slice(from, to), this.marks);
  };
}

export const CodeBlock = Plain.extend({
  onBeforeCreate() { cutWithoutCopies(this.editor.schema); },

  addProseMirrorPlugins() {
    return [new Plugin<Colours>({
      key,
      state: {
        init: (_, state) => look(state.doc),
        apply: (tr, old) => (tr.docChanged || tr.getMeta(key) ? look(tr.doc, old, tr) : old),
      },
      props: { decorations: (state) => key.getState(state)!.set },
      view: (view) => new Later(view),
    })];
  },

  addKeyboardShortcuts() {
    const others = this.parent?.() ?? {};
    return {
      ...others,
      /** A new line starts where the one before it did. */
      Enter: (props) => {
        if (others.Enter?.(props)) return true;
        const { $from, from, to } = this.editor.state.selection;
        if ($from.parent.type !== this.type || to > $from.end()) return false;
        const line = $from.parent.textContent.slice(0, $from.parentOffset).split('\n').at(-1)!, indent = /^[ \t]*/.exec(line)![0];
        const blank = !line.trim(); // then nothing was written here, and the spaces only were in the way
        return this.editor.commands.command(({ tr }) => {
          tr.insertText(`\n${blank ? '' : indent}`, blank ? from - line.length : from, to).scrollIntoView();
          return true;
        });
      },
    };
  },

  addNodeView() {
    return ({ node, editor, getPos, decorations }) => {
      const dom = element('div', 'code-block'), head = element('div', 'code-head'), pick = element('select', 'code-language'), copy = element('button', 'code-copy', 'Copy');
      const pre = element('pre'), code = element('code');
      head.contentEditable = 'false';
      copy.type = 'button';
      pick.setAttribute('aria-label', 'Language');
      const guessed = new Option('', '');
      pick.append(guessed, new Option('Plain text', 'plaintext'), element('hr'), ...languages.map(([id, name]) => new Option(name, id)));
      head.append(pick, copy);
      pre.append(code);
      pre.spellcheck = false;
      dom.append(head, pre);

      let shown = node;
      const show = (now: Node, all: readonly Decoration[]) => {
        shown = now;
        const chosen = now.attrs.language as string | null, value = chosen ? known(chosen) ?? chosen : '';
        const guess = all.find((d) => d.spec.guess !== undefined)?.spec.guess as string | undefined;
        guessed.text = guess && guess !== 'plaintext' ? `${nameOf(guess)} (detected)` : 'Detect language';
        if (![...pick.options].some((o) => o.value === value)) pick.append(new Option(value, value));
        pick.value = value;
      };
      show(node, decorations as readonly Decoration[]);

      pick.addEventListener('change', () => {
        const pos = getPos();
        if (pos !== undefined) editor.chain().command(({ tr }) => { tr.setNodeAttribute(pos, 'language', pick.value || null); return true; }).focus().run();
      });
      copy.addEventListener('click', () => void navigator.clipboard.writeText(shown.textContent).then(() => {
        copy.textContent = 'Copied';
        setTimeout(() => { copy.textContent = 'Copy'; }, 1200);
      }));

      return {
        dom, contentDOM: code,
        update: (now, all) => {
          if (now.type !== shown.type) return false;
          show(now, all as readonly Decoration[]);
          return true;
        },
        stopEvent: (event) => head.contains(event.target as globalThis.Node),
        ignoreMutation: (change) => change.type !== 'selection' && !code.contains(change.target),
      };
    };
  },
});
