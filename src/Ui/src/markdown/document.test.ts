import { getSchema } from '@tiptap/core';
import { Fragment, type Node } from '@tiptap/pm/model';
import { describe, expect, it } from 'vitest';
import { parse, serialize } from './document';
import { kit } from './schema';

const schema = getSchema(kit());
const back = (text: string) => serialize(parse(text, schema));
/** Pieces of text with the same marks are one piece, as in the editor. */
const join = (node: Node): Node => (node.isText ? node : node.copy(Fragment.fromArray(Array.from({ length: node.childCount }, (_, i) => join(node.child(i))))));
const doc = (...content: unknown[]) => join(schema.nodeFromJSON({ type: 'doc', content }));
const p = (...content: unknown[]) => ({ type: 'paragraph', content: content.map((c) => (typeof c === 'string' ? { type: 'text', text: c } : c)) });

describe('a file that is only read and saved stays the way it is', () => {
  const same: Record<string, string> = {
    'headings and text': '# Title\n\nSome text with **bold**, *italic*, ~~gone~~ and `code`.\n\n## Next\n\nMore.\n',
    'lists in lists': '- one\n- two\n  - deeper\n  - and\n    1. numbered\n    2. twice\n- three\n',
    'a list to tick off': '- [ ] milk\n- [x] bread\n  - [ ] rye\n',
    'bullets and boxes in one list': '- plain\n\n* [ ] box\n',
    'code with its language': '```csharp\nvar x = 1;\n\nif (x > 0) { }\n```\n',
    'code that holds a fence': '````markdown\n```js\nx\n```\n````\n',
    'a quote with two paragraphs': '> first\n>\n> second\n',
    'a table': '| Name | Size |\n| ---- | ---: |\n| a\\|b | 12   |\n| `x`  |      |\n',
    'links and pictures': 'See https://example.com/a_b and [this](https://example.com "Title").\n\n![A cat](pictures/cat.png)\n',
    'line breaks': 'milk\neggs\nbread\n',
    'html of any kind': '<div align="center">\n  <b>hi</b>\n</div>\n\nPress <kbd>Ctrl</kbd> now.\n',
    'settings at the top': '---\ntitle: Mine\ntags: [a, b]\n---\n\n# Text\n',
    'footnotes and references': 'As said[^1] in [the docs][docs].\n\n[^1]: https://example.com\n\n[docs]: https://example.com/docs\n',
    'paths and names with signs in them': 'C:\\temp\\my_file.txt, 5 * 3 = 15, a_b_c, #tag, x < y && y > z\n',
    'a line across': 'above\n\n---\n\nbelow\n',
    'bold code': 'The **`--flag`** option\n',
    'an empty line on purpose': 'a\n\n\u00a0\n\nb\n',
    'items with more than one paragraph': '1. first\n\n   more about it\n2. second\n\n   ```\n   code\n   ```\n',
  };
  for (const [what, text] of Object.entries(same)) it(what, () => expect(back(text)).toBe(text));

  it('nothing at all', () => { expect(back('')).toBe(''); expect(parse('', schema).childCount).toBe(1); });
  it('line ends of Windows', () => expect(back('a\r\n\r\nb\r\n')).toBe('a\n\nb\n'));
});

describe('what is typed as text does not turn into something else', () => {
  const texts = [
    '# not a heading', '- not a list', '1. not a list', '12) neither', '> not a quote', '---', '===', '***', '+ plus', '| a | b |', '```', '~~~',
    '*stars*', '_lines_', '**two**', '~~wave~~', '`tick`', '[text](https://example.com)', '![x](y.png)', '<b>tag</b>', '<https://example.com>', '&amp; &copy;', 'back\\slash \\* end\\',
    '[ ] box', '[x] box', '[^1]: note', '[a]: https://example.com', '  two spaces in front', '    four', '\ttab', 'a  b   c', '    - code?', ':---', '\\', '*', '_', '#', '-', '$x$', '😀 *', 'a\u00a0b', '<!-- x -->', '<br>',
  ];
  for (const text of texts) {
    it(JSON.stringify(text), () => {
      const again = parse(serialize(doc(p(text))), schema);
      expect(again.childCount).toBe(1);
      expect(again.firstChild!.type.name).toBe('paragraph');
      expect(again.textContent.replaceAll('\u00a0', ' ')).toBe(text.replaceAll('\u00a0', ' ').replaceAll('\t', '    '));
    });
  }
  it('the same after a line break', () => {
    for (const text of texts) {
      const again = parse(serialize(doc(p('before', { type: 'hardBreak' }, text))), schema);
      expect([text, again.childCount, again.firstChild!.type.name]).toEqual([text, 1, 'paragraph']);
      expect(again.firstChild!.childCount).toBeGreaterThanOrEqual(3);
      expect(again.textContent.replaceAll('\u00a0', ' ')).toBe('before' + text.replaceAll('\u00a0', ' ').replaceAll('\t', '    '));
    }
  });
});

// ---- notes made up at random: whatever can be put together in the editor has to come back from the file ------------------

function maker(seed: number) {
  const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const pick = <T,>(from: readonly T[]) => from[Math.floor(random() * from.length)];
  const some = <T,>(most: number, make: () => T) => Array.from({ length: 1 + Math.floor(random() * most) }, make);
  const words = ['note', 'two words', 'a_b', '5 * 3', '#1', '1.', '- x', '`', '<i>', '&lt;', 'C:\\dir', 'end.', '(x)', '[y]', '!', '|', '~', '"q"', 'https://example.com/x', '😀', '**', '=', '>'];
  const text = () => {
    const kind = random(), word = pick(words);
    if (kind < 0.55) return { type: 'text', text: word };
    if (kind < 0.65) return { type: 'hardBreak' };
    if (kind < 0.7) return { type: 'image', attrs: { src: 'pictures/a b.png', alt: 'x' } };
    const marks = pick([['bold'], ['italic'], ['strike'], ['code'], ['bold', 'italic'], ['bold', 'code'], ['link'], ['link', 'bold']]);
    return { type: 'text', text: word, marks: marks.map((type) => (type === 'link' ? { type, attrs: { href: 'https://example.com/(a)', title: pick([null, 'T "x"']) } } : { type })) };
  };
  // Line breaks at the ends of a paragraph, and next to each other, mean nothing in Markdown.
  const line = () => some(5, text).flatMap((t) => [t, { type: 'text', text: ' ' }]).filter((t, i, all) => t.type !== 'hardBreak' || (i > 0 && i < all.length - 2));
  const paragraph = () => ({ type: 'paragraph', content: [{ type: 'text', text: pick(['Aa', 'Bb', 'Cc']) }, ...line(), { type: 'text', text: 'z' }] });
  const code = () => ({ type: 'codeBlock', attrs: { language: pick([null, 'js', 'c++']) }, content: [{ type: 'text', text: pick(['a = 1', '```\nx\n```', '  in\n\nout', '# no', '- [ ] x']) }] });
  const block = (depth: number): unknown => {
    const kind = random();
    if (depth > 2 || kind < 0.4) return paragraph();
    if (kind < 0.5) return code();
    if (kind < 0.56) return { type: 'horizontalRule' };
    if (kind < 0.62) return { type: 'heading', attrs: { level: pick([1, 2, 3, 6]) }, content: paragraph().content.filter((t) => t.type !== 'hardBreak') };
    if (kind < 0.7) return { type: 'blockquote', content: some(3, () => block(depth + 1)) };
    if (kind < 0.76) return { type: 'table', content: ['tableHeader', 'tableCell', 'tableCell'].map((type) => ({ type: 'tableRow', content: [0, 1].map(() => ({ type, content: [paragraph()] })) })) };
    if (kind < 0.8) return paragraph();
    const list = pick(['bulletList', 'orderedList', 'taskList']), item = list === 'taskList' ? 'taskItem' : 'listItem';
    return { type: list, ...(list === 'orderedList' && { attrs: { start: pick([1, 1, 9]) } }), content: some(3, () => ({
      type: item, ...(item === 'taskItem' && { attrs: { checked: random() < 0.5 } }), content: [paragraph(), ...(random() < 0.4 ? some(2, () => block(depth + 1)) : [])],
    })) };
  };
  return () => doc(...some(6, () => block(0)));
}

/** The same whether spaces stand inside or beside bold text, which nobody can see. */
const plain = (node: Node) => {
  const all: string[] = [];
  node.descendants((n, _, parent) => {
    if (!n.isText) all.push(`${n.type.name}${JSON.stringify(n.attrs)}`);
    else if (n.text!.trim()) all.push(`${n.text!.replaceAll('\u00a0', ' ').trim()}|${n.marks.map((m) => m.type.name + (m.attrs.href ?? '')).sort().join()}|${parent!.type.name}`);
  });
  return all.join('\n').replace(/([^|\n]*)\|([^|\n]*)\|paragraph\n(?=[^|\n]*\|\2\|paragraph)/g, '$1 '); // neighbours with the same marks
};

it('notes put together at random come back from their file', () => {
  for (let seed = 1; seed <= 400; seed++) {
    const note = maker(seed)(), text = serialize(note), again = parse(text, schema);
    expect(plain(again), `seed ${seed}:\n${text}`).toBe(plain(note));
    expect(plain(parse(serialize(again), schema)), `seed ${seed}, saved twice:\n${text}`).toBe(plain(again));
  }
});
