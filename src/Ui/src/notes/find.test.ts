import { getSchema } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { parse } from '../markdown/document';
import { kit } from '../markdown/schema';
import { findIn, findInText, moved, pattern } from './find';

const schema = getSchema(kit());
const words = (text: string, sought: string, each = false) => {
  const doc = parse(text, schema), regex = pattern(sought, each);
  return regex ? findIn(doc, regex).map(({ from, to }) => doc.textBetween(from, to, '|', '*')) : null;
};

describe('words in a note are found', () => {
  it('in text, headings, lists, tables and code, whatever their case', () => {
    expect(words('# Quick\n\nA quick fox\n\n- QUICK\n\n| quick |\n| --- |\n| x |\n\n```js\nconst quick = 1;\n```\n\n> <b>quick</b>\n', 'quick')).toEqual(['Quick', 'quick', 'QUICK', 'quick', 'quick', 'quick']);
  });
  it('when half of them is bold, after a line break and beside a picture', () => {
    expect(words('milk\nand **br**ead ![](a.png) bread\n', 'bread')).toEqual(['bread', 'bread']);
  });
  it('as they are typed, signs and spaces included', () => {
    expect(words('a.b (c) a+b axb\n', 'a.b')).toEqual(['a.b']);
    expect(words('a.b (c) a+b\n', '(c) a+')).toEqual(['(c) a+']);
    expect(words('one two, one  two\n', 'one two')).toEqual(['one two']);
    expect(pattern(' ')?.test('a\u00a0b')).toBe(true); // a space that holds two words together looks the same
    expect(words('straße 😀 Ärger\n', 'ä')).toEqual(['Ä']);
    expect(words('straße 😀 Ärger\n', '😀 ä')).toEqual(['😀 Ä']);
  });
  it('one by one if they come from the search of the library', () => {
    expect(words('milk and more milk, not bread. Breadcrumbs\n', '  bread milk ', true)).toEqual(['milk', 'milk', 'bread', 'Bread']);
    expect(words('foobar foo\n', 'foo foobar', true)).toEqual(['foobar', 'foo']);
  });
  it('not at all without anything to look for', () => {
    expect([pattern(''), pattern('', true), pattern('  ', true)]).toEqual([null, null, null]);
    expect(words('text\n', 'none')).toEqual([]);
  });
  it('not over the end of a paragraph', () => expect(words('one\n\ntwo\n', 'onetwo')).toEqual([]));
  it('again in the same note for something else', () => {
    const doc = parse('one two\n', schema);
    expect([/one/giu, /two/giu, /one/giu].map((r) => findIn(doc, r).map((f) => f.from))).toEqual([[1], [5], [1]]);
  });
  it('in the Markdown itself', () => expect(findInText('**a** [a](a)', /a/giu).map((f) => f.from)).toEqual([2, 7, 10]));
});

it('a place in a text stays with the words around it when something else changes', () => {
  expect(moved(4, 'one two', 'one two')).toBe(4);
  expect(moved(5, 'one two', 'one and two')).toBe(9);
  expect(moved(4, 'one two three', 'one two')).toBe(4);
  expect(moved(8, 'one two three', 'two three')).toBe(4);
  expect(moved(5, 'one two', '')).toBe(0);
  expect(moved(0, '', 'one')).toBe(0);
});
