// The notes on the desktop: each is read once, however many panels show it, and again when the program says that something
// has changed. Boxes are ticked right here.
import { useEffect } from 'react';
import { host, type Note } from '../bridge/host';
import { createStore } from '../model/createStore';
import { getState } from '../model/store';
import { tick } from './tick';

export type Sheet = { state: 'there'; text: string; changed: string } | { state: 'gone' } | { state: 'locked' };

const { get, set, use } = createStore<{ sheets: Record<string, Sheet>; latest: Note[] | null }>({ sheets: {}, latest: null });
/** How many of the latest notes are offered. */
export const OFFERED = 5;

/** Who is on screen, by the id of the note; "latest" stands for the list of them. */
const watched = new Map<string, number>();
const LATEST = '';
/** Counts what was ticked, so that an answer from before it can be told apart. */
let ticks = 0;
let missed = false;

let last: Promise<unknown> = Promise.resolve();
/** One after the other, or a note would be read while a tick in it is still being saved. */
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const run = last.then(job, job);
  last = run.catch(() => {});
  return run;
}

const put = (id: string, sheet: Sheet) => set({ sheets: { ...get().sheets, [id]: sheet } });

const look = (id: string) => inTurn(async () => {
  if (!watched.has(id)) return;
  if (id === LATEST) {
    const { notes } = await host.call('notes.list');
    return set({ latest: notes.toSorted((a, b) => b.changed.localeCompare(a.changed)) });
  }
  const before = get().sheets[id], then = ticks;
  let now: Sheet;
  try {
    const found = await host.call('notes.read', { id });
    now = found ? { state: 'there', ...found } : { state: 'gone' };
  } catch {
    now = before?.state === 'there' ? before : { state: 'locked' }; // somebody else has it open for themselves right now
  }
  if (then === ticks && JSON.stringify(now) !== JSON.stringify(before)) put(id, now);
});

function lookAgain() {
  missed = false;
  for (const id of watched.keys()) void look(id).catch(() => {});
}
// Every pause in typing saves a note, and usually in a window that covers the panels. So they wait until they are seen.
host.on('notes', () => { if (getState().paused) missed = true; else lookAgain(); });
host.on('state', ({ paused }) => { if (paused === false && missed) lookAgain(); });

function useWatch(id: string | undefined) {
  useEffect(() => {
    if (id === undefined) return;
    const others = watched.get(id) ?? 0;
    watched.set(id, others + 1);
    if (!others) void look(id).catch(() => {});
    return () => void (watched.get(id) === 1 ? watched.delete(id) : watched.set(id, watched.get(id)! - 1));
  }, [id]);
}

/** Undefined until it has been read. */
export function useSheet(id: string | undefined): Sheet | undefined {
  useWatch(id);
  return use((s) => (id === undefined ? undefined : s.sheets[id]));
}

/** All notes, the one that was changed last at the top. */
export function useLatest(wanted: boolean): Note[] | null {
  useWatch(wanted ? LATEST : undefined);
  return use((s) => s.latest);
}

/** Ticks a box at once, and saves the note. If that fails it shows what the note really says, and the error is thrown. */
export async function tickBox(id: string, index: number) {
  const sheet = get().sheets[id];
  if (sheet?.state !== 'there') return;
  ticks++;
  put(id, { ...sheet, text: tick(sheet.text, index) });
  try {
    await inTurn(async () => {
      const now = get().sheets[id];
      if (now?.state !== 'there') return;
      const changed = await host.call('notes.write', { id, text: now.text.toWellFormed(), known: now.changed });
      const after = get().sheets[id];
      if (after?.state === 'there') put(id, { ...after, changed });
    });
  } catch (e) {
    void look(id).catch(() => {});
    throw e;
  }
}
