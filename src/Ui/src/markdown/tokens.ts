// Reads Markdown. What comes out is used for writing in a note (document.ts) and for only showing one (html.ts).
import MarkdownIt, { type Token } from 'markdown-it';

const md = MarkdownIt({ html: true, linkify: true, breaks: true });
md.linkify.set({ fuzzyLink: false, fuzzyEmail: false }); // or "readme.md" would lead to a website in Moldova
md.disable('reference'); // its definitions show nowhere, so they would be lost when the note is saved again
md.normalizeLink = md.normalizeLinkText = (url) => url; // an address stays the way it was written

export { md };

/** A line that is meant to be empty holds this, because Markdown itself drops empty ones. */
export const BLANK = '\u00a0';

export const CHECKBOX = /^\[([ xX])\](?:\s+|$)/;

/** Settings that some programs keep at the top of a file, between two lines of dashes. */
const FRONT = /^---\n(?=[\w-]+\s*:)[\s\S]*?\n---(?:\n|$)/;

const { Token: NewToken } = new md.core.State('', md, {});
const token = (type: string, tag: string, nesting: -1 | 0 | 1, more: Partial<Token> = {}): Token =>
  Object.assign(new NewToken(type, tag, nesting), { block: true }, more);

type ListKind = 'bullet_list' | 'task_list';
const itemOf = { bullet_list: 'list_item', task_list: 'task_item' } as const;

/** Whether a list item starts with a box to tick, and what stands in it. */
function boxOf(tokens: Token[], item: number): string | null {
  if (tokens[item + 1]?.type !== 'paragraph_open') return null;
  return CHECKBOX.exec(tokens[item + 2].content)?.[1] ?? null;
}

/** Inside a paragraph: "<br>" is an ordinary line break, and a line that only stands for an empty one is empty. */
function tidyInline(inline: Token, skip = 0) {
  let children = inline.children!;
  if (skip) children = children.map((c, i) => (i ? c : Object.assign(c, { content: c.content.slice(skip) })));
  children = children.map((c) => (c.type === 'html_inline' && /^<br\s*\/?>$/i.test(c.content) ? token('hardbreak', 'br', 0, { block: false }) : c));
  inline.children = children.length === 1 && children[0].content === BLANK ? [] : children;
}

/**
 * Markdown knows no lists to tick off and puts text straight into the cells of a table. Here such lists become a kind of
 * their own, apart from the bullets around them, and every cell gets a paragraph.
 */
function tidy(tokens: Token[]): Token[] {
  const out: Token[] = [], lists: (ListKind | 'ordered' | null)[] = [], items: string[] = [];
  tokens.forEach((t, i) => {
    const list = lists.at(-1);
    switch (t.type) {
      case 'bullet_list_open': return void lists.push(null);
      case 'bullet_list_close': {
        const kind = lists.pop() as ListKind | null;
        return kind && void out.push(token(`${kind}_close`, 'ul', -1));
      }
      case 'ordered_list_open': lists.push('ordered'); break;
      case 'ordered_list_close': lists.pop(); break;
      case 'list_item_open': {
        const box = list === 'ordered' ? null : boxOf(tokens, i), kind = box === null ? 'bullet_list' : 'task_list';
        if (list !== 'ordered' && list !== kind) {
          if (list) out.push(token(`${list}_close`, 'ul', -1));
          out.push(token(`${kind}_open`, 'ul', 1));
          lists[lists.length - 1] = kind;
        }
        const item = list === 'ordered' ? 'list_item' : itemOf[kind];
        items.push(item);
        if (item === 'list_item') break;
        return void out.push(token('task_item_open', 'li', 1, { meta: { checked: box !== ' ' } }));
      }
      case 'list_item_close': out.push(token(`${items.pop()}_close`, 'li', -1)); return;
      case 'inline': {
        const item = tokens[i - 2], box = item?.type === 'list_item_open' && items.at(-1) === 'task_item' ? CHECKBOX.exec(t.content) : null;
        tidyInline(t, box?.[0].length);
        const cell = /^t[hd]_open$/.test(tokens[i - 1].type);
        return void out.push(...(cell ? [token('paragraph_open', 'p', 1, { hidden: true }), t, token('paragraph_close', 'p', -1, { hidden: true })] : [t]));
      }
    }
    out.push(t);
  });
  return out;
}

/** The parts of a note, one after the other. */
export function read(text: string): Token[] {
  const front = FRONT.exec(text)?.[0] ?? '';
  const rest = tidy(md.parse(text.slice(front.length), {}));
  return front ? [token('front_matter', '', 0, { content: front.trimEnd() }), ...rest] : rest;
}
