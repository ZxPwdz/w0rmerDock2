import { expect, test } from 'vitest';
import type { DeskPanel } from '../model/config';
import { farewell, known, putBack } from './list';

const panel = (id: string, more: Partial<DeskPanel> = {}): DeskPanel => ({ id, kind: 'clock', x: 0, y: 0, size: 1, ...more });
const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((id) => panel(id));

test('what was removed comes back to its place, and whatever happened to the others stays', () => {
  expect(putBack([a, c], [b], [a, b, c])).toEqual([a, b, c]);
  expect(putBack([], [a, b], [a, b])).toEqual([a, b]);
  const moved = { ...c, x: 50 };
  expect(putBack([moved, d], [b], [a, b, c])).toEqual([b, moved, d]); // "a" was removed on its own in the meantime
});

test('kinds this version does not know are not shown', () => expect(known([a, panel('x', { kind: 'weather' as never }), b])).toEqual([a, b]));

test('it is said what has gone', () => {
  expect(farewell([a])).toBe('Removed the clock panel');
  expect(farewell([panel('n', { kind: 'note' }), panel('m', { kind: 'note' })])).toBe('Removed 2 note panels');
  expect(farewell([a, panel('n', { kind: 'note' })])).toBe('Removed 2 panels');
});
