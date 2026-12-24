// Code in a note: coloured while it is typed, in the language somebody chose or, as long as nobody did, in the one it looks
// like. That guess is only shown, never saved.
import { CodeBlock as Plain } from '@tiptap/extension-code-block';
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { Mapping } from '@tiptap/pm/transform';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { colour, detect, known, languages, nameOf } from '../markdown/code';

interface Block { pos: number; node: Node; guess: string }
interface Colours { blocks: Block[]; set: DecorationSet }

const key = new PluginKey<Colours>('colours');
const LATER = 450;

/** Blocks nobody typed in since the last look are the same objects as before, so all this is only done for the others. */
const painted = new WeakMap<Node, { language: string; from: Decoration[]; pos: number }>();

function paint({ node, pos, guess }: Block): Decoration[] {
  const language = node.attrs.language ? known(node.attrs.language) ?? 'plaintext' : guess;
  const before = painted.get(node);
  if (before?.language === language && before.pos === pos) return before.from;
  let at = pos + 1;
  const from = colour(node.textContent, language).flatMap(({ text, look }) => {
    const start = at;
    at += text.length;
    return look ? [Decoration.inline(start, at, { class: look })] : [];
  });
  painted.set(node, { language, from, pos });
  return from;
}

function look(doc: Node, old?: Colours, mapping?: Mapping, guesses?: Map<Node, string>): Colours {
  const blocks: Block[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === 'codeBlock') {
      const before = old?.blocks.find((b) => b.node === node) ?? old?.blocks.find((b) => mapping?.map(b.pos) === pos);
      blocks.push({ node, pos, guess: guesses?.get(node) ?? before?.guess ?? (node.attrs.language ? '' : detect(node.textContent)) });
    }
    return !node.isTextblock;
  });
  const same = old && mapping && blocks.length === old.blocks.length && blocks.every((b, i) => b.node === old.blocks[i].node && b.guess === old.blocks[i].guess);
  const set = same ? old.set.map(mapping, doc)
    : DecorationSet.create(doc, blocks.flatMap((b) => [Decoration.node(b.pos, b.pos + b.node.nodeSize, {}, { guess: b.guess }), ...paint(b)]));
  return { blocks, set };
}

/** Looks again at what the language might be, once the typing stops. */
class Guesser {
  private timer = 0;
  private seen = new WeakSet<Node>();
  constructor(private readonly view: EditorView) { this.update(); }

  private get open() { return key.getState(this.view.state)!.blocks.filter((b) => !b.node.attrs.language && !this.seen.has(b.node)); }

  update() {
    if (!this.open.length) return;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      const better = new Map<Node, string>();
      for (const { node, guess } of this.open) {
        this.seen.add(node);
        const now = detect(node.textContent);
        if (now !== guess) better.set(node, now);
      }
      if (better.size) this.view.dispatch(this.view.state.tr.setMeta(key, better).setMeta('addToHistory', false));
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

export const CodeBlock = Plain.extend({
  addProseMirrorPlugins() {
    return [new Plugin<Colours>({
      key,
      state: {
        init: (_, state) => look(state.doc),
        apply: (tr, old) => {
          const guesses = tr.getMeta(key) as Map<Node, string> | undefined;
          return tr.docChanged || guesses ? look(tr.doc, old, tr.mapping, guesses) : old;
        },
      },
      props: { decorations: (state) => key.getState(state)!.set },
      view: (view) => new Guesser(view),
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
