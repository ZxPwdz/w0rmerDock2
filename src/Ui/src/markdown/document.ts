// Between a Markdown file and the document that is being edited. What is written always reads back as the same note:
// where a character could be taken for a sign of Markdown, that is tried out and only then is it marked with a backslash.
import type { Mark, Node, Schema } from '@tiptap/pm/model';
import { TableMap } from '@tiptap/pm/tables';
import type { Token } from 'markdown-it';
import { MarkdownParser, MarkdownSerializer, type MarkdownSerializerState } from 'prosemirror-markdown';
import { BLANK, CHECKBOX, read } from './tokens';

type Reader = ConstructorParameters<typeof MarkdownParser>;
const readers = new WeakMap<Schema, MarkdownParser>();

/** How many cells a line of a table has. */
function cellsIn(line: string): number {
  const row = line.replace(/^[\s>]+/, '').trimEnd(), bars = row.match(/(?<!\\)\|/g)?.length ?? 0;
  return bars + 1 - Number(row.startsWith('|')) - Number(/(?<!\\)\|$/.test(row));
}
const addCells = (line: string, cell: string, count: number) => `${line.trimEnd()}${/(?<!\\)\|\s*$/.test(line) ? '' : ' |'}${` ${cell} |`.repeat(count)}`;

/** Markdown leaves out what a row has more of than the first one, and saving would lose that. So the first one gets as many cells as the longest. */
function readAll(text: string): Token[] {
  const tokens = read(text), lines = text.split('\n'), above = tokens[0]?.type === 'front_matter' ? tokens[0].content.split('\n').length : 0;
  let top = 0, width = 0, wider = false;
  for (const t of tokens) {
    if (t.type === 'table_open') [top, width] = [above + t.map![0], 0];
    if (t.type === 'th_open') width++;
    const more = t.type === 'tr_open' && width ? cellsIn(lines[above + t.map![0]]) - width : 0;
    if (more <= 0) continue;
    [lines[top], lines[top + 1]] = [addCells(lines[top], '', more), addCells(lines[top + 1], '---', more)];
    [width, wider] = [width + more, true];
  }
  const all = wider ? read(lines.join('\n')) : tokens;
  for (const t of all) if (t.type === 'inline' && t.content.includes('[](')) t.children = t.children!.flatMap(named);
  return all;
}

/** A link without any words to click on could neither be seen nor kept. It shows its address. */
function named(token: Token, i: number, all: Token[]): Token[] {
  const href = token.type === 'link_open' && all[i + 1]?.type === 'link_close' && token.attrGet('href');
  return href ? [token, Object.assign(Object.create(Object.getPrototypeOf(token)), token, { type: 'text', tag: '', attrs: null, nesting: 0, content: href })] : [token];
}

function readerFor(schema: Schema): MarkdownParser {
  let reader = readers.get(schema);
  if (!reader) {
    const tokenizer = { parse: readAll } as unknown as Reader[1];
    const align = (t: Token) => /text-align:(\w+)/.exec(String(t.attrGet('style') ?? ''))?.[1] ?? null;
    readers.set(schema, reader = new MarkdownParser(schema, tokenizer, {
      paragraph: { block: 'paragraph' },
      heading: { block: 'heading', getAttrs: (t) => ({ level: Number(t.tag.slice(1)) }) },
      blockquote: { block: 'blockquote' },
      bullet_list: { block: 'bulletList' },
      ordered_list: { block: 'orderedList', getAttrs: (t) => ({ start: Number(t.attrGet('start') ?? 1) }) },
      list_item: { block: 'listItem' },
      task_list: { block: 'taskList' },
      task_item: { block: 'taskItem', getAttrs: (t) => ({ checked: !!t.meta?.checked }) },
      code_block: { block: 'codeBlock', noCloseToken: true },
      fence: { block: 'codeBlock', getAttrs: (t) => ({ language: t.info.trim() || null }), noCloseToken: true },
      front_matter: { block: 'rawBlock', noCloseToken: true },
      html_block: { block: 'rawBlock', noCloseToken: true },
      hr: { node: 'horizontalRule' },
      table: { block: 'table' },
      thead: { ignore: true },
      tbody: { ignore: true },
      tr: { block: 'tableRow' },
      th: { block: 'tableHeader', getAttrs: (t) => ({ align: align(t) }) },
      td: { block: 'tableCell', getAttrs: (t) => ({ align: align(t) }) },
      hardbreak: { node: 'hardBreak' },
      softbreak: { node: 'hardBreak' }, // whoever starts a new line in a note wants to see one
      image: { node: 'image', getAttrs: (t) => ({ src: t.attrGet('src'), alt: t.content || null, title: t.attrGet('title') || null }) },
      strong: { mark: 'bold' },
      em: { mark: 'italic' },
      s: { mark: 'strike' },
      link: { mark: 'link', getAttrs: (t) => ({ href: t.attrGet('href'), title: t.attrGet('title') || null }) },
      code_inline: { mark: 'code', noCloseToken: true },
      html_inline: { mark: 'raw', noCloseToken: true },
    }));
  }
  return reader;
}

export const parse = (text: string, schema: Schema): Node => {
  const doc = readerFor(schema).parse(text.replace(/\r\n?/g, '\n'));
  return doc.childCount ? doc : schema.topNodeType.createAndFill()!;
};

// ---- the text inside a paragraph ----------------------------------------------------------------------------------------

/** How many characters get a backslash: none, those that usually mean something, or every single one. */
type Care = 0 | 1 | 2;
const special = [/(?!)/g, /[\\`*_~[\]<&]/g, /[!-/:-@[-`{-~]/g];
/** What only means something at the start of a line. */
const lineStart = /^([#+=>|:-]|\d+(?=[.)]))/;

const mixable = { mixable: true, expelEnclosingWhitespace: true };
const ticks = (text: string) => '`'.repeat(Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length)) + 1);
const wrapCode = (text: string) => {
  const fence = ticks(text), pad = /^`|`$|^ .*\S.* $/.test(text) ? ' ' : '';
  return [fence + pad, pad + fence];
};
const address = (href: string) => (/[\s()<>]/.test(href) || !href ? `<${href.replace(/[<>]/g, '\\$&')}>` : href);
const titled = (title: string | null) => (title ? ` "${title.replace(/["\\]/g, '\\$&')}"` : '');

function writerWith(care: Care) {
  const escaped = (text: string) => text.replace(special[care], '\\$&');
  /** An address that stands for itself needs nothing around it, or no more than <>. */
  const bare = (node: Node) => {
    const [link, more] = node.marks as readonly Mark[];
    return !more && link?.type.name === 'link' && !link.attrs.title && link.attrs.href === node.text && /^https?:\/\/[^\s<>]+$/.test(node.text!);
  };
  let open = false;
  return new MarkdownSerializer({
    text: (state, node) => state.text(bare(node) ? node.text! : escaped(node.text!), false),
    hardBreak: (state) => state.text('\n', false),
    image: (state, node) => state.write(`![${(node.attrs.alt ?? '').replace(/[[\]\\]/g, '\\$&')}](${address(node.attrs.src ?? '')}${titled(node.attrs.title)})`),
    paragraph: (state, node) => state.renderInline(node),
  }, {
    bold: { open: '**', close: '**', ...mixable },
    italic: { open: '*', close: '*', ...mixable },
    strike: { open: '~~', close: '~~', ...mixable },
    link: {
      open: (_: MarkdownSerializerState, _mark, parent, index) => ((open = !bare(parent.child(index))) ? '[' : care ? '<' : ''),
      close: (_: MarkdownSerializerState, mark) => (open ? `](${address(mark.attrs.href ?? '')}${titled(mark.attrs.title)})` : care ? '>' : ''),
      mixable: true,
    },
    code: { open: (_s, _m, parent, index) => wrapCode(parent.child(index).text!)[0], close: (_s, _m, parent, index) => wrapCode(parent.child(index - 1).text!)[1], escape: false },
    raw: { open: '', close: '', escape: false },
  }, { hardBreakNodeName: 'hardBreak' });
}
const writers = [writerWith(0), writerWith(1), writerWith(2)];

/** Whether two pieces of text are the same to the eye. */
const alike = (a: Node, b: Node) => a.childCount === b.childCount && children(a).every((part, i) => {
  const other = b.child(i);
  return part.text === other.text && part.hasMarkup(other.type, other.attrs, part.marks) && part.marks.length === other.marks.length && part.marks.every((m) => m.isInSet(other.marks));
});

/** Spaces at the ends of a line. Those in front count, so they are made to stay; nobody sees the ones behind. An empty line stays one. */
const tidyLines = (text: string, care: Care) => text.trimEnd().split('\n').map((line) => {
  const start = /^[ \t]*/.exec(line)![0], rest = line.slice(start.length).trimEnd();
  if (!rest) return BLANK;
  return BLANK.repeat(start.replaceAll('\t', '    ').length) + (care ? rest.replace(lineStart, (m) => (/\d/.test(m) ? m : `\\${m}`)).replace(/^(\d+)([.)])/, '$1\\$2') : rest);
}).join('\n');

const known = new WeakMap<Node, string>(); // a paragraph that did not change is the same object as before

/** Nothing in such a line could be taken for a sign, wherever it stands. That is true of most, and saves trying it out. */
const harmless = /^(?=\p{L})[\p{L}\p{N}\p{Emoji_Presentation},.;'"’‘“”„?!()%€$–—…-]+:?( [\p{L}\p{N}\p{Emoji_Presentation},.;'"’‘“”„?!()%€$–—…-]+:?)*$/u;
const simple = (node: Node) => children(node).every((part, i, all) => (part.isText ? !part.marks.length && harmless.test(part.text!) : part.type.name === 'hardBreak' && all[i - 1]?.isText && all[i + 1]?.isText));

/** Line breaks inside a piece of HTML are not those of the text around it. */
const HELD = '\ufdd0';
const holding = (node: Node): Node[] => children(node).map((part) =>
  part.text?.includes('\n') && part.marks.some((m) => m.type.name === 'raw') ? part.type.schema.text(part.text.replaceAll('\n', HELD), part.marks) : part);

/** The text of a paragraph or heading, with as few backslashes as will do. */
function inline(node: Node): string {
  let text = known.get(node);
  if (text !== undefined) return text;
  const { schema } = node.type;
  if (simple(node)) text = node.textBetween(0, node.content.size, '', '\n');
  else for (const [care, spaced] of [[0], [1], [2], [1, true], [2, true]] as const) {
    const wanted = schema.nodes.paragraph.create(null, spaced ? withSpaces(node) : node.content);
    text = tidyLines(writers[care].serialize(schema.topNodeType.create(null, wanted.type.create(null, holding(wanted)))), care).replaceAll(HELD, '\n');
    const back = parse(text, schema);
    if (back.childCount === 1 && back.firstChild!.type === wanted.type && alike(trimmed(back.firstChild!), trimmed(wanted))) break;
  }
  known.set(node, text!);
  return text!;
}

const sign = /[\p{P}\p{S}]/u, letter = /[^\s\p{P}\p{S}]/u;
const flanked = ['bold', 'italic', 'strike'];

/** Markdown can't make a sign bold that touches a letter. The two get a space in between. */
function withSpaces(node: Node): Node[] {
  const all = children(node), only = (a: Node, b: Node | undefined) => a.marks.some((m) => flanked.includes(m.type.name) && !m.isInSet(b?.marks ?? []));
  return all.flatMap((part, i) => {
    const before = all[i - 1], space = node.type.schema.text(' ');
    if (!part.isText || !before?.isText) return [part];
    const last = [...before.text!].at(-1)!, first = [...part.text!][0];
    return (only(part, before) && sign.test(first) && letter.test(last)) || (only(before, part) && sign.test(last) && letter.test(first)) ? [space, part] : [part];
  });
}

/** The same without what nobody sees: spaces at the end of a line, and line breaks at the very end. */
function trimmed(node: Node): Node {
  const parts = children(node), { schema } = node.type;
  const kept = parts.map((part, i) => {
    if (!part.isText) return part;
    const last = !parts[i + 1] || parts[i + 1].type.name === 'hardBreak', text = part.text!.replaceAll('\t', '    ').replaceAll(BLANK, ' ');
    const shown = last ? text.trimEnd() : text;
    return shown ? schema.text(shown, part.marks) : null;
  }).filter((part) => part !== null);
  while (kept.at(-1)?.type.name === 'hardBreak') kept.pop();
  return node.type.create(null, kept);
}

const oneLine = (text: string) => text.replaceAll('\n', '<br>');

// ---- blocks -------------------------------------------------------------------------------------------------------------

const children = (node: Node) => Array.from({ length: node.childCount }, (_, i) => node.child(i));
/** Without the spaces at the end. BLANK is not one of them. */
const cut = (line: string) => line.replace(/ +$/, '');
const indent = (text: string, first: string, others: string) => text.split('\n').map((line, i) => cut((i ? others : first) + line)).join('\n');
const isList = (node: Node | undefined) => !!node && /List$/.test(node.type.name);
const family = (node: Node) => (node.type.name === 'orderedList' ? 'ordered' : 'bullets');

function list(node: Node, other: boolean): string {
  const ordered = node.type.name === 'orderedList';
  return children(node).map((item, i) => {
    const sign = ordered ? `${(node.attrs.start ?? 1) + i}${other ? ')' : '.'} ` : other ? '* ' : '- ';
    const box = item.type.name === 'taskItem' ? `[${item.attrs.checked ? 'x' : ' '}] ` : '';
    let text = blocks(item, !box);
    if (!box && !ordered && CHECKBOX.test(text)) text = `\\${text}`; // a box that was typed as text
    return indent(text, sign + box, ' '.repeat(sign.length));
  }).join('\n');
}

/** Markdown has no cells that reach over others. What stands in one goes to its first place, and the rest stays empty. */
function table(node: Node): string {
  const { map, width, height } = TableMap.get(node), written = new Set<number>();
  const rows = Array.from({ length: height }, (_, r) => Array.from({ length: width }, (_, c) => {
    const at = map[r * width + c], cell = at && !written.has(at) ? node.nodeAt(at) : null;
    written.add(at);
    return cell ? children(cell).map((p) => (p.isTextblock ? oneLine(inline(p)) : p.textContent)).join('<br>').replaceAll('|', '\\|').trim() : '';
  }));
  const columns = Array.from({ length: width }, (_, c) => Math.min(40, Math.max(3, ...rows.map((row) => row[c]?.length ?? 0))));
  const line = (cells: string[]) => `| ${columns.map((w, c) => (cells[c] ?? '').padEnd(w)).join(' | ')} |`;
  const align = children(node.firstChild!).map((cell) => cell.attrs.align as string | null);
  const rule = columns.map((w, c) => ({ left: `:${'-'.repeat(w - 1)}`, right: `${'-'.repeat(w - 1)}:`, center: `:${'-'.repeat(w - 2)}:` })[align[c] ?? ''] ?? '-'.repeat(w));
  return [line(rows[0]), `| ${rule.join(' | ')} |`, ...rows.slice(1).map(line)].join('\n');
}

function block(node: Node, first: boolean, inItem: boolean, other: boolean): string {
  switch (node.type.name) {
    case 'heading': return `${'#'.repeat(node.attrs.level)} ${oneLine(inline(node)).replace(/#+$/, (m) => `\\${m}`)}`.trimEnd();
    case 'codeBlock': {
      const { language } = node.attrs, tilde = language?.includes('`'); // one that holds such a sign would end right there
      const fence = tilde ? '~'.repeat(Math.max(3, ...(node.textContent.match(/~+/g) ?? []).map((run) => run.length + 1))) : '```'.padEnd(ticks(node.textContent).length, '`');
      return `${fence}${language ?? ''}\n${node.textContent}${node.childCount ? '\n' : ''}${fence}`;
    }
    case 'rawBlock': return node.textContent;
    case 'horizontalRule': return inItem || first ? '***' : '---'; // dashes would be part of the list, or the start of settings
    case 'blockquote': return indent(blocks(node), '> ', '> ');
    case 'table': return table(node);
    case 'bulletList': case 'orderedList': case 'taskList': return list(node, other);
    default: return node.content.size ? inline(node) : BLANK;
  }
}

const whole = new WeakMap<Node, string>();
/** The same once more: most of a long note stays as it was between one save and the next. */
function blockOnce(node: Node, first: boolean, inItem: boolean, other: boolean): string {
  if (first || inItem || other) return block(node, first, inItem, other);
  let text = whole.get(node);
  if (text === undefined) whole.set(node, text = block(node, first, inItem, other));
  return text;
}

/** Everything inside of something, with the empty lines in between that Markdown needs. */
function blocks(parent: Node, skipEmptyStart = false): string {
  let all = children(parent);
  const inItem = /Item$/.test(parent.type.name), root = parent.type === parent.type.schema.topNodeType;
  if (skipEmptyStart && inItem && all.length > 1 && !all[0].content.size) all = all.slice(1);
  if (root) while (all.length && all.at(-1)!.type.name === 'paragraph' && !all.at(-1)!.content.size) all.pop();
  let text = '', other = false;
  all.forEach((node, i) => {
    const before = all[i - 1];
    // Two lists in a row would become one, unless the second has other signs.
    other = isList(node) && isList(before) && family(node) === family(before) ? !other : false;
    const emptyStart = inItem && !i && node.type.name === 'paragraph' && !node.content.size;
    const close = inItem && before?.type.name === 'paragraph' && before.content.size > 0 && isList(node)
      && node.firstChild!.textContent !== '' && (node.type.name !== 'orderedList' || (node.attrs.start ?? 1) === 1);
    text += (i ? (close ? '\n' : '\n\n') : '') + (emptyStart ? '' : blockOnce(node, root && !i, inItem, other));
  });
  return text;
}

export function serialize(doc: Node): string {
  const text = blocks(doc);
  return text ? `${text}\n` : '';
}

/** Writes a note down, but for as long as it says what the file does, the way that has it: others write Markdown a little differently. */
export function faithful(text: string, doc: Node): (now: Node) => string {
  let own: string | undefined;
  return (now) => {
    if (now === doc) return text;
    const written = serialize(now);
    return written === (own ??= serialize(doc)) ? text : written;
  };
}
