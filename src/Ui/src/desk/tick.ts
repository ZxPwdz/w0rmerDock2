import { read } from '../markdown/tokens';

/** Ticks a box of a to-do list in the text of a note, or takes the tick away. "index" counts the boxes from the top. */
export function tick(text: string, index: number): string {
  const tokens = read(text), items = tokens.flatMap((t, i) => (t.type === 'task_item_open' ? [i] : []));
  // The box is in the first line of the paragraph behind it. Settings at the top of the file are not counted there.
  const above = tokens[0]?.type === 'front_matter' ? tokens[0].content.split('\n').length : 0;
  const line = tokens[(items[index] ?? -2) + 1]?.map?.[0];
  if (line === undefined) return text;
  const lines = text.split('\n');
  lines[above + line] = lines[above + line].replace(/\[([ xX])\]/, (_, mark) => (mark === ' ' ? '[x]' : '[ ]'));
  return lines.join('\n');
}
