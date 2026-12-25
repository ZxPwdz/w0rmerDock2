// The parts of a menu that have to do with what is open.
import type { OpenApp, OpenWindow } from '../bridge/host';
import type { Entry } from '../menu/MenuList';
import { getState } from '../model/store';
import { closeWindows, dontShow, keep, openAnother, showWindow } from './actions';
import type { Chooser, Say } from './bars';
import { choicesOf, decide, hasIcon, type Choice } from './choice';

/** For a program that is open. If it was one of its windows that was clicked, that one comes first, and otherwise all of them. */
export function entriesForOpen(app: OpenApp, { bar, say, window }: { bar: Chooser; say: Say; window?: OpenWindow }): Entry[] {
  const several = app.windows.length > 1;
  return [
    ...(window ? [{ label: window.front ? 'Minimise' : 'Bring to the front', strong: true, act: () => showWindow(window) }]
      : [...app.windows.map((w) => ({ label: w.title || app.name, checked: w.front, act: () => showWindow(w) })), 'line' as const]),
    { label: 'Open another', act: () => openAnother(app, say) },
    ...(hasIcon(app, getState().config.items) ? [] : [{ label: 'Keep on the dock', act: () => void keep(app, say) }]),
    { label: "Don't show it here", act: () => dontShow(app, bar, say) },
    'line',
    ...(window || !several ? [{ label: 'Close', danger: true, act: () => closeWindows(window ? [window] : app.windows, say) }] : []),
    ...(several ? [{ label: 'Close all its windows', danger: true, act: () => closeWindows(app.windows, say) }] : []),
  ];
}

/** A tick for each program that shows: what is open right now, what was decided about before, and all the others. */
export function programEntries(bar: Chooser, open: OpenApp[]): Entry[] {
  const { now, before } = choicesOf(bar.filter(), open), { others } = bar.filter();
  const entry = ({ id, name, picture, show }: Choice): Entry =>
    ({ label: name, picture, stay: true, checked: show, act: () => bar.save({ apps: decide(bar.filter(), { id, name }, !show) }) });
  return [
    ...now.map(entry),
    ...(before.length ? [{ title: 'Not open right now' }, ...before.map(entry)] : []),
    ...(now.length || before.length ? ['line' as const] : []),
    { label: 'All others', stay: true, checked: others, act: () => bar.save({ others: !others }) },
  ];
}
