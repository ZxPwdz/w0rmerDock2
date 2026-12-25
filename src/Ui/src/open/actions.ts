// What can be done to a program that is open, whichever bar it shows on.
import { host, type OpenApp, type OpenWindow } from '../bridge/host';
import { removeItem } from '../model/config';
import { getState, saveItems, setState } from '../model/store';
import type { Chooser, Say } from './bars';
import { decide, undecide } from './choice';

const telling = (say: Say) => (problem: string | undefined) => { if (problem) say(problem); };

/** Brings it to the front, or puts it away if it is there already. */
export const showWindow = (window: OpenWindow) => void host.call('open.show', { window: window.id });

export const closeWindows = (windows: OpenWindow[], say: Say) => void host.call('open.close', { windows: windows.map((w) => w.id) }).then(telling(say));

export const openAnother = (app: OpenApp, say: Say) => void host.call('open.another', { app: app.id }).then(telling(say));

/** Puts an icon for it at the end of the dock, where it stays when the program is closed. */
export async function keep(app: OpenApp, say: Say) {
  const item = await host.call('open.keep', { app: app.id });
  if (!item) return say(`${app.name} can't be added to the dock.`);
  // The program will say so as well, but only in a moment, and until then it would show twice.
  setState({ open: getState().open.map((a) => (a.id === app.id ? { ...a, items: [...a.items, item.id] } : a)) });
  saveItems([...getState().config.items, item]);
  say(`Added ${app.name} to the dock`, () => saveItems(removeItem(getState().config.items, item.id)));
}

export function dontShow(app: OpenApp, bar: Chooser, say: Say) {
  const before = bar.filter().apps;
  bar.save({ apps: decide(bar.filter(), app, false) });
  say(`${app.name} won't show here any more`, () => bar.save({ apps: undecide(bar.filter(), app.id, before) }));
}
