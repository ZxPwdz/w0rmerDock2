import { CHECKBOX, read } from '../markdown/tokens';

/** Ticks a box of a to-do list in the text of a note, or takes the tick away. "index" counts the boxes from the top. */
export function tick(text: string, index: number): string {
  const item = read(text).filter((t) => t.type === 'task_item_open')[index];
  if (!item?.map) return text;
  const lines = text.split('\n'), line = item.map[0];
  const start = lines[line].search(/\[[ xX]\]/);
  if (start < 0 || !CHECKBOX.test(lines[line].slice(start))) return text;
  lines[line] = `${lines[line].slice(0, start)}[${lines[line][start + 1] === ' ' ? 'x' : ' '}]${lines[line].slice(start + 3)}`;
  return lines.join('\n');
}
