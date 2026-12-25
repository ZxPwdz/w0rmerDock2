import { describe, expect, test } from 'vitest';
import { toHtml } from '../markdown/html';
import { tick } from './tick';

const list = '# List\n\n- [ ] Milk\n- [x] Bread\n- [ ] Cheese\n';

describe('ticking a box', () => {
  test('changes this one and nothing else', () => {
    expect(tick(list, 0)).toBe(list.replace('[ ] Milk', '[x] Milk'));
    expect(tick(list, 1)).toBe(list.replace('[x] Bread', '[ ] Bread'));
    expect(tick(list, 2)).toBe(list.replace('[ ] Cheese', '[x] Cheese'));
  });

  test('twice leaves it as it was, whatever it was written with', () => {
    expect(tick(tick(list, 2), 2)).toBe(list);
    expect(tick('* [X] Done', 0)).toBe('* [ ] Done');
  });

  test('finds the right one below settings, in lists inside others and in quotes', () => {
    const text = '---\ntitle: a\ntags: b\n---\n\n- [ ] one\n  - [ ] two\n  - three\n    - [ ] four\n\n> - [ ] five\n\n* [ ] six\n';
    const words = ['one', 'two', 'four', 'five', 'six'];
    words.forEach((word, i) => expect(tick(text, i)).toBe(text.replace(`[ ] ${word}`, `[x] ${word}`)));
  });

  test('is not misled by brackets in the text, code or a list without boxes', () => {
    const text = '- [ ] see [ ] and [x]\n- plain\n\n```\n- [ ] code\n```\n\n- [ ] last\n';
    expect(tick(text, 0)).toBe(text.replace('- [ ] see', '- [x] see'));
    expect(tick(text, 1)).toBe(text.replace('- [ ] last', '- [x] last'));
  });

  test('counts the boxes in the same order as they are shown', () => {
    const text = '- [ ] a\n  1. [ ] numbered\n  - [ ] b\n- [ ] c\n\n> - [ ] d\n', count = toHtml(text).split('class="box"').length - 1;
    for (let i = 0; i < count; i++) {
      const shown = [...toHtml(tick(text, i)).matchAll(/data-checked="(\w+)"/g)].map((m) => m[1] === 'true');
      expect(shown).toEqual(Array.from({ length: count }, (_, k) => k === i));
    }
  });

  test('that is not there changes nothing', () => {
    expect(tick(list, 9)).toBe(list);
    expect(tick('No list at all', 0)).toBe('No list at all');
    expect(tick('', 0)).toBe('');
  });
});
