// What the panels with graphs show: the readings of the last couple of minutes. They come every two seconds, and none at
// all while nobody can see the panels.
import { host, type SystemReading } from '../bridge/host';
import { createStore } from '../model/createStore';

export type Measure = 'cpu' | 'gpu' | 'memory' | 'down' | 'up';
export const measures: Measure[] = ['cpu', 'gpu', 'memory', 'down', 'up'];
/** As many as a graph is wide. */
export const LENGTH = 60;

export type History = Record<Measure, number[]>;

export const follow = (before: History, reading: SystemReading): History =>
  Object.fromEntries(measures.map((m) => [m, reading[m] == null ? before[m] : [...before[m], reading[m]].slice(-LENGTH)])) as History;

export const { get: getReadings, set, use: useReadings } = createStore<{ now: SystemReading | null; past: History }>({
  now: null, past: Object.fromEntries(measures.map((m) => [m, []])) as unknown as History,
});

host.on('system', (now) => { if (now) set({ now, past: follow(getReadings().past, now) }); });

// ---- graphs ---------------------------------------------------------------------------------------------------------

/** Below this a network graph stays flat: every PC whispers a little all the time. */
const QUIET = 64 * 1024;

/** The top of a graph without an end of its own. It goes in doubles, so that the graph does not change its scale with every reading. */
export const roof = (values: number[]) => 2 ** Math.ceil(Math.log2(Math.max(QUIET, ...values)));

/** The line of a graph, newest reading at the right end, and the same closed to an area below it. */
export function graph(values: number[], top: number, width: number, height: number): { line: string; area: string } {
  if (!values.length) return { line: '', area: '' };
  const step = width / (LENGTH - 1), y = (v: number) => (height * (1 - Math.max(0, Math.min(1, v / top)))).toFixed(1);
  const list = values.length === 1 ? [values[0], values[0]] : values, first = width - (list.length - 1) * step;
  const x = (i: number) => (first + i * step).toFixed(1);
  // Rounded off between the readings, which never goes past them.
  let line = `M${x(0)} ${y(list[0])}`;
  for (let i = 1; i < list.length - 1; i++) line += `Q${x(i)} ${y(list[i])} ${((+x(i) + +x(i + 1)) / 2).toFixed(1)} ${((+y(list[i]) + +y(list[i + 1])) / 2).toFixed(1)}`;
  line += `L${width} ${y(list.at(-1)!)}`;
  return { line, area: `${line}V${height}H${x(0)}Z` };
}

// ---- in words -------------------------------------------------------------------------------------------------------

const digits = (n: number) => n.toFixed(n < 10 ? 1 : 0);

export function bytes(n: number): string {
  const gb = n / 1024 ** 3;
  return gb >= 1000 ? `${(gb / 1024).toFixed(2)} TB` : `${digits(gb)} GB`;
}

export function speed(perSecond: number): string {
  const kb = perSecond / 1024;
  return kb < 1000 ? `${Math.round(kb)} KB/s` : `${digits(kb / 1024)} MB/s`;
}
