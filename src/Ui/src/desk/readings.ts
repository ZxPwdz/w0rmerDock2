// What the panels with graphs show: the readings of the last couple of minutes. They come every two seconds, and none at
// all while nobody can see the panels.
import { host, type SystemReading } from '../bridge/host';
import { createStore } from '../model/createStore';
import { remembered } from './contents';

export type Measure = 'cpu' | 'gpu' | 'memory' | 'down' | 'up';
export const measures: Measure[] = ['cpu', 'gpu', 'memory', 'down', 'up'];
/** As many as a graph is wide. */
export const LENGTH = 60;
/** Milliseconds from one to the next. */
const BEAT = 2000;

/** Null where nothing was measured, because nobody was looking. */
export type Values = (number | null)[];
export type History = Record<Measure, Values>;
interface Readings { now: SystemReading | null; past: History }

/** From the time before, until the first reading comes. */
const before = remembered();

const nothing = Object.fromEntries(measures.map((m) => [m, []])) as unknown as History;

/** @param missed How many readings there would have been since the last one. They leave a gap in the graphs. */
export const follow = (before: History, reading: SystemReading, missed = 0): History =>
  Object.fromEntries(measures.map((m) => {
    const past = before[m], value = reading[m] ?? null;
    if (!past.length) return [m, value === null ? past : [value]];
    return [m, [...past, ...Array<null>(Math.min(missed, LENGTH)).fill(null), value].slice(-LENGTH)];
  })) as History;

export const { get: getReadings, set, use: useReadings } = createStore<Readings>({ now: null, past: nothing });

let last = 0;
host.on('system', (now) => {
  if (!now) return;
  const { now: old, past } = getReadings(), time = performance.now();
  const missed = old ? Math.max(0, Math.round((time - last) / BEAT) - 1) : 0;
  last = time;
  set({ now: { ...now, drives: now.drives ?? old?.drives }, past: follow(past, now, missed) });
});

/** Not every PC reports how busy its graphics are. */
export const hasGraphics = ({ now, past }: Readings) => (now ? past.gpu.some((v) => v !== null) : before.graphics);
export const drivesOf = ({ now }: Readings) => now?.drives?.length ?? before.drives;

// ---- graphs ---------------------------------------------------------------------------------------------------------

/** Below this a network graph stays flat: every PC whispers a little all the time. */
const QUIET = 64 * 1024;

/** The top of a graph without an end of its own. It goes in doubles, so that the graph does not change its scale with every reading. */
export const roof = (values: Values) => 2 ** Math.ceil(Math.log2(Math.max(QUIET, ...values.map((v) => v ?? 0))));

/** The line of a graph, newest reading at the right end, and the same closed to an area below it. */
export function graph(values: Values, top: number, width: number, height: number): { line: string; area: string } {
  const step = width / (LENGTH - 1), first = width - (values.length - 1) * step;
  const x = (i: number) => +(first + i * step).toFixed(1), y = (v: number) => +(1 + (height - 2) * (1 - Math.max(0, Math.min(1, v / top)))).toFixed(1);

  let line = '', area = '';
  for (let from = 0; from < values.length; from++) {
    if (values[from] === null) continue;
    let to = from;
    while (to + 1 < values.length && values[to + 1] !== null) to++;
    const at = (i: number) => ({ x: x(i), y: y(values[i]!) });
    // A single reading is a short line. Between several it is rounded off, which never goes past them.
    let piece = from === to ? `M${+(x(from) - step).toFixed(1)} ${at(from).y}` : `M${x(from)} ${at(from).y}`;
    const start = piece.slice(1).split(' ')[0];
    for (let i = from + 1; i < to; i++) {
      const a = at(i), b = at(i + 1);
      piece += `Q${a.x} ${a.y} ${+((a.x + b.x) / 2).toFixed(1)} ${+((a.y + b.y) / 2).toFixed(1)}`;
    }
    piece += `L${x(to)} ${at(to).y}`;
    line += piece;
    area += `${piece}V${height}H${start}Z`;
    from = to;
  }
  return { line, area };
}

// ---- in words -------------------------------------------------------------------------------------------------------

const digits = (n: number) => n.toFixed(n < 9.95 ? 1 : 0);

/** A size in its number and its unit, which are not written equally large. */
export function bytes(n: number): [string, string] {
  const gb = n / 1024 ** 3;
  return gb >= 1000 ? [(gb / 1024).toFixed(gb / 1024 < 9.995 ? 2 : 1), 'TB'] : [digits(gb), 'GB'];
}

export function speed(perSecond: number): [string, string] {
  const kb = perSecond / 1024;
  return kb < 999.5 ? [String(Math.round(kb)), 'KB/s'] : [digits(kb / 1024), 'MB/s'];
}
