import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpenApp } from '../bridge/host';
import type { Entry } from '../menu/MenuList';
import type { Config } from '../model/config';

const calls: [string, unknown][] = [], answers: Record<string, unknown> = {};
vi.mock('../bridge/host', () => ({ host: { on() {}, call: async (method: string, args: unknown) => { calls.push([method, args]); return answers[method]; } } }));
const { getState, setState } = await import('../model/store');
const { onDock, onTop } = await import('./bars');
const { entriesForOpen, programEntries } = await import('./entries');

const brave: OpenApp = { id: 'brave.exe', name: 'Brave', picture: 'open/brave.exe', items: [], windows: [{ id: 1, title: 'Tea', front: true }, { id: 2, title: '' }] };
const notepad: OpenApp = { id: 'notepad.exe', name: 'Notepad', picture: 'open/notepad.exe', items: ['pad'], windows: [{ id: 3, title: 'List', away: true }] };

const said: { text: string; undo?: () => void }[] = [], say = (text: string, undo?: () => void) => void said.push({ text, undo });
const labels = (entries: Entry[]) => entries.map((e) => (e === 'line' ? '-' : 'title' in e ? `# ${e.title}` : `${e.checked ? '+' : ''}${e.label}`)).join(' | ');
const press = async (entries: Entry[], label: string) => {
  const entry = entries.find((e) => e !== 'line' && 'label' in e && e.label === label);
  (entry as { act: () => void }).act();
  await Promise.resolve().then(() => {}).then(() => {});
};
const config = () => getState().config;

beforeEach(() => {
  calls.length = said.length = 0;
  for (const method of Object.keys(answers)) delete answers[method];
  setState({
    open: [brave, notepad],
    config: { items: [{ id: 'pad', kind: 'app', name: 'Notepad' }], open: { apps: [], others: false }, top: { on: true, theme: 'aurora', autoHide: false, narrow: true, apps: [], others: true } } as unknown as Config,
  });
});

describe('the menu of a window', () => {
  const menu = (app: OpenApp, i: number) => entriesForOpen(app, { bar: onTop, say, window: app.windows[i] });

  it('starts with what a click does', () => {
    expect(labels(menu(brave, 0))).toBe("Minimise | Open another | Keep on the dock | Don't show it here | - | Close | Close all its windows");
    expect(labels(menu(brave, 1))).toMatch(/^Bring to the front \|/);
  });

  it('offers only what makes sense', () => expect(labels(menu(notepad, 0))).toBe("Bring to the front | Open another | Don't show it here | - | Close"));

  it('closes this window, or all of the program', async () => {
    await press(menu(brave, 1), 'Close');
    await press(menu(brave, 1), 'Close all its windows');
    expect(calls).toEqual([['open.close', { windows: [2] }], ['open.close', { windows: [1, 2] }]]);
    expect(said).toEqual([]);
  });

  it('says why something did not work', async () => {
    answers['open.close'] = 'Windows does not allow it.';
    answers['open.another'] = 'It is gone.';
    await press(menu(brave, 0), 'Close');
    await press(menu(brave, 0), 'Open another');
    expect(said.map((s) => s.text)).toEqual(['Windows does not allow it.', 'It is gone.']);
  });
});

describe('the menu of a program', () => {
  it('has all its windows, by their titles', () => {
    expect(labels(entriesForOpen(brave, { bar: onDock, say }))).toBe("+Tea | Brave | - | Open another | Keep on the dock | Don't show it here | - | Close all its windows");
    expect(labels(entriesForOpen(notepad, { bar: onDock, say }))).toMatch(/^List \| - \| .*- \| Close$/);
  });
});

describe('keeping a program on the dock', () => {
  const menu = () => entriesForOpen(brave, { bar: onTop, say, window: brave.windows[0] });

  it('puts its icon at the end, once and not twice, and can be taken back', async () => {
    answers['open.keep'] = { id: 'new', kind: 'app', name: 'Brave' };
    await press(menu(), 'Keep on the dock');
    expect(config().items.map((i) => i.id)).toEqual(['pad', 'new']);
    expect(getState().open[0].items).toEqual(['new']); // so the dock leaves out the other one at once
    said[0].undo!();
    expect(config().items.map((i) => i.id)).toEqual(['pad']);
  });

  it('says so if it can not be done', async () => {
    await press(menu(), 'Keep on the dock');
    expect(config().items).toHaveLength(1);
    expect(said.map((s) => s.text)).toEqual(["Brave can't be added to the dock."]);
  });
});

describe('not showing a program', () => {
  it('concerns only the bar it was asked on, and can be taken back', async () => {
    await press(entriesForOpen(brave, { bar: onTop, say, window: brave.windows[0] }), "Don't show it here");
    expect(config().top).toEqual({ on: true, theme: 'aurora', autoHide: false, narrow: true, others: true, apps: [{ id: 'brave.exe', name: 'Brave', show: false }] });
    expect(config().open).toEqual({ apps: [], others: false });
    said[0].undo!();
    expect(config().top.apps).toEqual([]);
  });
});

describe('the list with the ticks', () => {
  const list = () => programEntries(onDock, [brave, notepad]);

  it('has every program that is open, and all others', () => expect(labels(list())).toBe('Brave | Notepad | - | All others'));

  it('ticks and unticks without closing the menu', async () => {
    await press(list(), 'Notepad');
    expect(labels(list())).toBe('Brave | +Notepad | - | All others');
    await press(list(), 'All others');
    expect(labels(list())).toBe('+Brave | +Notepad | - | +All others');
    await press(list(), 'Notepad');
    expect(labels(list())).toBe('+Brave | Notepad | - | +All others');
    expect(config().open).toEqual({ others: true, apps: [{ id: 'notepad.exe', name: 'Notepad', show: false }] });
    expect(list().every((e) => e === 'line' || ('stay' in e && e.stay))).toBe(true);
  });

  it('keeps those that were decided about and are not open', async () => {
    await press(list(), 'Notepad');
    expect(labels(programEntries(onDock, [brave]))).toBe('Brave | # Not open right now | +Notepad | - | All others');
    expect(labels(programEntries(onTop, []))).toBe('+All others');
  });
});
