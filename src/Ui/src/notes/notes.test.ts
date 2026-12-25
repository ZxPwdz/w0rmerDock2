// How notes get to the disk, with a program played by the test: it is slow, it fails, and others change its files meanwhile.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NotesMemory } from '../bridge/host';
import { createNotes } from '../bridge/mockNotes';

type Page = typeof import('./notes');
const bridge = vi.hoisted(() => ({ call: (..._: unknown[]): unknown => undefined, on: (..._: unknown[]): void => {} }));
vi.mock('../bridge/host', () => ({ host: { call: (...all: unknown[]) => bridge.call(...all), on: (...all: unknown[]) => bridge.on(...all) } }));

const wait = (ms = 1000) => vi.advanceTimersByTimeAsync(ms);
const locked = 'The process cannot access the file because it is being used by another process.';

/** The program, with these notes in its folder. */
function program(start: Record<string, string> = {}) {
  let news = 0;
  const listeners = new Map<string, (data: unknown) => void>(), calls: [method: string, args: Record<string, string>][] = [];
  const emit = (event: string, data?: unknown) => listeners.get(event)?.(data);
  const notes = createNotes(start, () => { clearTimeout(news); news = setTimeout(() => emit('notes'), 300) as unknown as number; });
  const it = {
    ...notes, emit, calls,
    /** How long every answer takes. */
    slow: 0,
    /** What goes wrong, by method. */
    fails: {} as Record<string, string>,
    of: (method: string) => calls.filter((c) => c[0] === method).map((c) => c[1]),
    text: (id: string) => notes.files.get(id)?.text,
    ids: () => [...notes.files.keys()].sort(),
  };
  bridge.on = (event, listener) => void listeners.set(event as string, listener as never);
  bridge.call = async (method, args) => {
    calls.push([method as string, args as never]);
    if (method === 'window.close') emit('leaving');
    if (it.slow) await new Promise((r) => setTimeout(r, it.slow));
    if (it.fails[method as string]) throw new Error(it.fails[method as string]);
    return (notes.answers as unknown as Record<string, (args: unknown) => unknown>)[method as string]?.(args);
  };
  return it;
}

/** Starts the page. What it remembers from last time are the open notes, the first of them in front. */
async function start(files: Record<string, string> = {}, open: string[] = [], more: Partial<NotesMemory> = {}) {
  const host = program(files);
  if (open.length || Object.keys(more).length) host.remember({ tabs: open, active: open[0] ?? null, pinned: [], sort: 'changed', ...more });
  vi.resetModules();
  const page = await import('./notes');
  const starting = page.startNotes();
  await wait(0);
  await starting;
  return { host, page };
}

/** Somebody at the keyboard: an editor for the note in front. */
function editor(page: Page, key = page.get().active!) {
  const me = {
    key, text: page.textOf(key), firstLine: false,
    type(text: string) { me.text = text; page.touched(key); },
    tab: () => page.get().tabs.find((t) => t.key === key),
  };
  page.attach(key, { read: () => me.text, show: (text) => { me.text = text; }, onFirstLine: () => me.firstLine });
  return me;
}
const names = (page: Page) => page.get().tabs.filter((t) => !t.closing).map((t) => t.name);
const message = (page: Page) => page.get().toast?.text ?? '';
const front = (page: Page) => page.get().tabs.find((t) => t.key === page.get().active);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-03-01T12:00:00Z') });
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', { hash: '' });
  vi.stubGlobal('document', { activeElement: null });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('typing', () => {
  it('is saved once it stops for a moment', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']), me = editor(page);
    me.type('one two\n');
    await wait(300);
    me.type('one two three\n');
    await wait(300);
    expect(host.of('notes.write')).toEqual([]);
    expect(me.tab()!.state).toBe('typing');
    await wait(200);
    expect(host.text('A.md')).toBe('one two three\n');
    expect(host.of('notes.write').length).toBe(1);
    expect(me.tab()!.state).toBe('saved');
  });

  it('is saved every few seconds if it never stops', async () => {
    const { host, page } = await start({ 'A.md': '' }, ['A.md']), me = editor(page);
    for (let i = 0; i < 40; i++) { me.type(`${me.text}x`); await wait(200); }
    expect(host.of('notes.write').length).toBeGreaterThanOrEqual(2);
    expect(host.of('notes.write').length).toBeLessThanOrEqual(3);
  });

  it('while a save is running goes with the next one', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']), me = editor(page);
    host.slow = 1000;
    me.type('first\n');
    await wait(900);
    me.type('first and second\n');
    await wait(600);
    expect(host.text('A.md')).toBe('first\n');
    expect(me.tab()!.state).toBe('typing');
    await wait(3000);
    expect(host.text('A.md')).toBe('first and second\n');
    expect(host.ids()).toEqual(['A.md']);
    expect(me.tab()!.state).toBe('saved');
  });

  it('that changes nothing in the end does not touch the file', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']), me = editor(page);
    me.type('one\n');
    await wait();
    expect(host.of('notes.write')).toEqual([]);
    expect(me.tab()!.state).toBe('saved');
  });

  it('with half an emoji in it is saved without that', async () => {
    const { host, page } = await start({ 'A.md': '' }, ['A.md']), me = editor(page);
    me.type('a \ud83d b\n');
    await wait();
    expect(host.text('A.md')).toBe('a \ufffd b\n');
  });

  it('while a save is running survives when the editor goes away before that save is done', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']), me = editor(page);
    host.slow = 1000;
    me.type('first\n');
    await wait(900); // the save is on its way
    me.type('first and second\n');
    page.attach(me.key, undefined);
    await wait(5000);
    expect(host.text('A.md')).toBe('first and second\n');
    expect(page.textOf(me.key)).toBe('first and second\n');
  });

  it('on its way to a file that turns out to be locked survives when the editor goes away', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']), me = editor(page);
    host.slow = 1000;
    host.fails['notes.write'] = locked;
    me.type('first\n');
    await wait(900); // the save is on its way
    page.attach(me.key, undefined);
    expect(editor(page, me.key).text).toBe('first\n'); // and whoever comes back meanwhile sees it
    page.attach(me.key, undefined);
    await wait(1000);
    expect(me.tab()!.state).toBe('failed');
    delete host.fails['notes.write'];
    await wait(8000);
    expect(host.text('A.md')).toBe('first\n');
  });

  it('while its text goes into another file survives when the editor goes away', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']), me = editor(page);
    host.fails['notes.write'] = locked;
    me.type('first\n');
    host.slow = 1000;
    host.emit('leaving');
    await wait(1500); // the copy is being made
    expect(host.of('notes.create').length).toBe(1);
    me.type('first and second\n');
    page.attach(me.key, undefined);
    delete host.fails['notes.write'];
    await wait(20000);
    expect([...host.files.values()].map((f) => f.text)).toContain('first and second\n');
  });

  it('survives when the editor goes away before it is saved', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']), me = editor(page);
    me.type('one two\n');
    page.attach(me.key, undefined);
    expect(page.textOf(me.key)).toBe('one two\n');
    await wait();
    expect(host.text('A.md')).toBe('one two\n');
  });
});

describe('a new note', () => {
  it('gets a file with its first words, and is called after its first line once that is finished', async () => {
    const { host, page } = await start();
    page.newNote();
    const me = editor(page);
    me.firstLine = true;
    await wait();
    expect(host.ids()).toEqual([]);
    me.type('# Sho');
    await wait();
    expect(host.ids()).toEqual(['Sho.md']);
    me.type('# Shopping list');
    await wait();
    expect(host.ids()).toEqual(['Sho.md']); // it would be called something else after every pause
    me.firstLine = false;
    me.type('# Shopping list\n\nMilk\n');
    await wait();
    expect(host.ids()).toEqual(['Shopping list.md']);
    expect(host.text('Shopping list.md')).toBe('# Shopping list\n\nMilk\n');
    expect(names(page)).toEqual(['Shopping list']);
  });

  it('that stays empty leaves nothing behind, and one that is empty again goes to the trash', async () => {
    const { host, page } = await start();
    page.newNote();
    await page.close(page.get().active!);
    expect(host.of('notes.create')).toEqual([]);
    page.newNote();
    const me = editor(page);
    me.type('Oops');
    await wait();
    me.type('');
    await wait();
    expect(host.text('Oops.md')).toBe('');
    void page.close(me.key);
    await wait();
    expect(host.ids()).toEqual(['.trash/Oops.md']);
    expect(page.get().tabs).toEqual([]);
  });

  it('is not made twice while the first is still empty', async () => {
    const { page } = await start();
    page.newNote();
    page.newNote('Work');
    expect(page.get().tabs.length).toBe(1);
    expect(front(page)!.folder).toBe('Work');
    editor(page).type('x');
    page.newNote();
    expect(page.get().tabs.length).toBe(2);
  });

  it('keeps a name that is typed while its file is being made', async () => {
    const { host, page } = await start();
    page.newNote();
    const me = editor(page);
    host.slow = 1000;
    me.type('Some text');
    await wait(900);
    page.nameTab(me.key, 'My name');
    expect(names(page)).toEqual(['My name']);
    await wait(6000);
    expect(host.ids()).toEqual(['My name.md']);
    expect(names(page)).toEqual(['My name']);
  });

  it('with only a name is kept as well', async () => {
    const { host, page } = await start();
    page.newNote('Work');
    page.nameTab(page.get().active!, '  Later ');
    await wait();
    expect(host.text('Work/Later.md')).toBe('');
  });

  it('whose first line is taken as a name gets a number, and does not ask for the name again and again', async () => {
    const { host, page } = await start({ 'Plan.md': 'old\n' });
    page.newNote();
    const me = editor(page);
    me.type('Plan\n');
    await wait();
    for (const text of ['Plan\n\na\n', 'Plan\n\nab\n', 'Plan\n\nabc\n']) { me.type(text); await wait(); }
    expect(host.ids()).toEqual(['Plan 2.md', 'Plan.md']);
    expect(host.text('Plan 2.md')).toBe('Plan\n\nabc\n');
    expect(host.of('notes.rename').length).toBe(0);
  });

  it('is called after its first line again when its name is taken away', async () => {
    const { host, page } = await start();
    page.newNote();
    const me = editor(page);
    me.type('First line\n\nmore\n');
    page.nameTab(me.key, 'Mine');
    await wait();
    expect(host.ids()).toEqual(['Mine.md']);
    page.nameTab(me.key, ' ');
    await wait();
    expect(host.ids()).toEqual(['First line.md']);
    expect(me.tab()!.named).toBe(false);
  });
});

describe('names', () => {
  it('come from the first line without its signs, and are never cut in the middle of an emoji', async () => {
    const { page } = await start();
    expect(page.nameFrom('\n\n## **Big** [plan](x.md) `now`\ntext')).toBe('Big plan now');
    expect(page.nameFrom('- [ ] Milk\n')).toBe('Milk');
    expect(page.nameFrom('```js\nconst x = 1;\n```')).toBe('const x = 1;');
    for (let n = 44; n < 50; n++) expect(page.nameFrom(`${'a'.repeat(n)}😀😀😀`).isWellFormed()).toBe(true);
    expect(page.nameFrom(`${'a'.repeat(47)}😀`)).toBe('a'.repeat(47));
    expect(page.nameFrom('one two three four five six seven eight nine ten eleven twelve')).toBe('one two three four five six seven eight nine ten');
  });

  it('are not said twice on a card', async () => {
    const { page } = await start(), card = (name: string, text: string) => page.beginning({ name, start: text });
    expect(card('Router', '# Router\n\n1. Hold\n')).toBe('1. Hold\n');
    expect(card('Router', '\n\n## **Router** ##\n\n\n    code\n')).toBe('    code\n');
    expect(card('Router', 'Router\n======\nText\n')).toBe('Text\n');
    expect(card('Shopping list', 'Shopping list\n\nMilk\n')).toBe('Milk\n');
    expect(card('What now', '# What: now?\n')).toBe(''); // as in the name of a file
    for (const [name, text] of [['Router 2', '# Router\n\nText\n'], ['Coffee', '- [ ] Coffee\n- [ ] Milk\n'], ['one', '> one\n'], ['x', '```\nx\n```\n'], ['a', '| a |\n| - |\n'], ['Notes', ''],
      ['one two three', 'one two three four\n'], ['title mine', '---\ntitle: mine\n---\n'], ['?', '# ?\n'], ['x', '    x\n']]) expect(card(name, text), text).toBe(text);
  });

  it('Windows does not take are changed, and the note shows what it is really called', async () => {
    const { host, page } = await start({ 'A.md': 'x\n' }, ['A.md']);
    page.nameTab(page.get().active!, 'What is 1/2? \ud83d');
    await wait();
    expect(host.ids()).toEqual(['What is 1 2.md']);
    expect(names(page)).toEqual(['What is 1 2']);
  });

  it('can be the same in two folders', async () => {
    const { host, page } = await start({ 'Work/Plan.md': 'work\n', 'Home/Plan.md': 'home\n' }, ['Work/Plan.md', 'Home/Plan.md']);
    editor(page).type('work 2\n');
    void page.show(page.get().tabs[1].key);
    await wait();
    editor(page).type('home 2\n');
    await wait();
    expect([host.text('Work/Plan.md'), host.text('Home/Plan.md')]).toEqual(['work 2\n', 'home 2\n']);
    void page.moveNote('Home/Plan.md', 'Work');
    await wait();
    expect(host.ids()).toEqual(['Work/Plan 2.md', 'Work/Plan.md']);
    editor(page).type('home 3\n');
    await wait();
    expect(host.text('Work/Plan 2.md')).toBe('home 3\n');
  });

  it('that can not be given are said, and never keep a note from being saved or closed', async () => {
    const { host, page } = await start({ 'A.md': 'x\n' }, ['A.md']), me = editor(page);
    host.fails['notes.rename'] = locked;
    me.type('y\n');
    page.nameTab(me.key, 'B');
    await wait();
    expect(host.text('A.md')).toBe('y\n');
    expect(names(page)).toEqual(['A']);
    expect(me.tab()!.state).toBe('saved');
    expect(message(page)).toBe('“A” could not be renamed: another program is using it.');
    void page.close(me.key);
    await wait();
    expect(page.get().tabs).toEqual([]);
  });

  it('given in the library stay, whatever the first line says', async () => {
    const { host, page } = await start();
    page.newNote();
    const me = editor(page);
    me.type('First line\n');
    await wait();
    void page.renameNote('First line.md', 'Chosen');
    await wait();
    me.type('First line\n\nmore\n');
    await wait();
    expect(host.ids()).toEqual(['Chosen.md']);
    expect(host.text('Chosen.md')).toBe('First line\n\nmore\n');
  });

  it('given in the library reach a note that gets its own one at the same moment', async () => {
    const { host, page } = await start();
    page.newNote();
    const me = editor(page);
    me.firstLine = true;
    me.type('Fir');
    await wait();
    me.firstLine = false;
    host.slow = 200;
    me.type('First line\n');
    void page.renameNote('Fir.md', 'Chosen'); // the save that comes before it calls the file "First line"
    await wait(5000);
    expect(host.ids()).toEqual(['Chosen.md']);
    expect(host.text('Chosen.md')).toBe('First line\n');
  });
});

describe('a save that fails', () => {
  it('is said once, tried again, and forgotten when it worked', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']), me = editor(page);
    host.locked.add('A.md');
    me.type('two\n');
    await wait();
    expect(message(page)).toBe('“A” could not be saved yet: another program is using it.');
    expect(me.tab()!.state).toBe('failed');
    page.set({ toast: null });
    await wait(12_000);
    expect(page.get().toast).toBe(null);
    expect(host.of('notes.write').length).toBeGreaterThan(2);
    host.locked.clear();
    await wait(5000);
    expect(host.text('A.md')).toBe('two\n');
    expect(me.tab()!.state).toBe('saved');
  });

  it('takes its message along when it works in the end', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']), me = editor(page);
    host.locked.add('A.md');
    me.type('two\n');
    await wait();
    expect(message(page)).not.toBe('');
    host.locked.clear();
    await wait(5000);
    expect(message(page)).toBe('');
  });

  it('on closing puts the text into another file and says so', async () => {
    const { host, page } = await start({ 'Work/A.md': 'one\n', 'B.md': 'b\n' }, ['Work/A.md', 'B.md']), me = editor(page);
    host.locked.add('Work/A.md');
    me.type('two\n');
    void page.close(me.key);
    await wait(100);
    expect(names(page)).toEqual(['B']);
    expect(front(page)!.name).toBe('B');
    await wait(5000);
    expect(host.text('Work/A.md')).toBe('one\n');
    expect(host.text('Work/A (not saved).md')).toBe('two\n');
    expect(message(page)).toBe('“A” could not be saved: another program is using it. What you wrote is now in “A (not saved)”.');
    expect(page.get().tabs.length).toBe(1);
  });

  it('on closing only needs a moment longer if the file is free again', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']), me = editor(page);
    host.locked.add('A.md');
    me.type('two\n');
    void page.close(me.key);
    await wait(1500);
    host.locked.clear();
    await wait(3000);
    expect(host.ids()).toEqual(['A.md']);
    expect(host.text('A.md')).toBe('two\n');
  });

  it('on closing brings the note back if there is no way to save it at all', async () => {
    const { host, page } = await start({ 'A.md': 'one\n', 'B.md': 'b\n' }, ['A.md', 'B.md']), me = editor(page);
    host.fails = { 'notes.write': 'A could not be saved: There is not enough space on the disk.', 'notes.create': 'There is not enough space on the disk.' };
    me.type('two\n');
    void page.close(me.key);
    await wait(5000);
    expect(front(page)!.name).toBe('A');
    expect(me.text).toBe('two\n');
    expect(page.get().toast).toMatchObject({ text: '“A” could not be saved: the drive is full.', label: 'Close it anyway', stays: true });
    page.get().toast!.act!();
    await wait();
    expect(names(page)).toEqual(['B']);
  });

  it('never leads to asking faster and faster while somebody types', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']), me = editor(page);
    host.locked.add('A.md');
    for (let i = 0; i < 100; i++) { me.type(`${i}\n`); await wait(100); }
    expect(host.of('notes.write').length).toBeLessThanOrEqual(5);
  });
});

describe('closing a note', () => {
  it('saves what was typed last, and the one beside it comes to the front at once', async () => {
    const { host, page } = await start({ 'A.md': 'a\n', 'B.md': 'b\n', 'C.md': 'c\n' }, ['A.md', 'B.md', 'C.md']);
    void page.show(page.get().tabs[1].key);
    await wait();
    const me = editor(page);
    host.slow = 500;
    me.type('b and more\n');
    void page.close(me.key);
    expect(names(page)).toEqual(['A', 'C']);
    expect(front(page)!.name).toBe('C');
    void page.show(page.get().tabs[0].key); // somebody goes on in the meantime
    await wait(5000);
    expect(host.text('B.md')).toBe('b and more\n');
    expect(front(page)!.name).toBe('A');
    expect(page.get().tabs.length).toBe(2);
  });

  it('and opening it again right away leaves it open', async () => {
    const { host, page } = await start({ 'A.md': 'a\n' }, ['A.md']), me = editor(page);
    host.slow = 300;
    me.type('a and more\n');
    void page.close(me.key);
    await wait(100);
    void page.openNote('A.md');
    await wait(5000);
    expect(names(page)).toEqual(['A']);
    expect(front(page)!.key).toBe(me.key);
    expect(host.text('A.md')).toBe('a and more\n');
  });

  it('closes all others but not itself, also after its tab has changed', async () => {
    const { page } = await start({ 'A.md': 'a\n', 'B.md': 'b\n', 'C.md': 'c\n' }, ['A.md', 'B.md', 'C.md']);
    const { key } = page.get().tabs[1];
    void page.openNote('B.md', 'x'); // its tab is another object now
    page.closeOthers(key);
    await wait();
    expect(names(page)).toEqual(['B']);
    expect(page.get().active).toBe(key);
  });
});

describe('a note that is locked', () => {
  it('when it is opened says so, is never shown as empty, and opens as soon as it can', async () => {
    const { host, page } = await start({ 'A.md': 'precious\n' });
    host.locked.add('A.md');
    void page.openNote('A.md');
    await wait();
    expect(front(page)).toMatchObject({ ready: false, trouble: 'another program is using it' });
    page.touched(front(page)!.key);
    void page.show(null);
    await wait();
    expect(host.of('notes.write')).toEqual([]);
    void page.openNote('A.md');
    host.locked.clear();
    await wait(6000);
    expect(front(page)).toMatchObject({ ready: true, trouble: undefined });
    expect(page.textOf(page.get().active!)).toBe('precious\n');
  });

  it('when it is read again keeps what it shows, and the others still follow', async () => {
    const { host, page } = await start({ 'A.md': 'a\n', 'B.md': 'b\n' }, ['A.md', 'B.md']), a = editor(page);
    void page.show(page.get().tabs[1].key);
    await wait();
    const b = editor(page);
    host.locked.add('A.md');
    host.outside('A.md', 'a from outside\n');
    host.outside('B.md', 'b from outside\n');
    await wait();
    expect([a.text, b.text]).toEqual(['a\n', 'b from outside\n']);
    host.locked.clear();
    await wait(6000);
    expect(a.text).toBe('a from outside\n');
    expect(host.text('A.md')).toBe('a from outside\n');
  });
});

describe('a change from outside', () => {
  it('shows, and is not saved over', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']), me = editor(page);
    host.outside('A.md', 'from outside\n');
    await wait();
    expect(me.text).toBe('from outside\n');
    me.type('from outside, and mine\n');
    await wait();
    expect(host.ids()).toEqual(['A.md']);
    expect(host.text('A.md')).toBe('from outside, and mine\n');
  });

  it('is there as well when the note has no editor yet', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']);
    host.outside('A.md', 'from outside\n');
    await wait();
    expect(page.textOf(page.get().active!)).toBe('from outside\n');
    editor(page).type('mine\n');
    await wait();
    expect(host.ids()).toEqual(['A.md']);
  });

  it('while something is typed is kept beside it, and that is said', async () => {
    const { host, page } = await start({ 'Work/A.md': 'one\n' }, ['Work/A.md']), me = editor(page);
    me.type('mine\n');
    host.outside('Work/A.md', 'theirs\n');
    await wait(2000);
    expect(me.text).toBe('mine\n');
    expect(host.text('Work/A.md')).toBe('mine\n');
    expect(host.text('Work/A (other version).md')).toBe('theirs\n');
    expect(message(page)).toBe('Another program changed “A” at the same time. Its version is now “A (other version)”.');
    page.get().toast!.act!();
    await wait();
    expect(front(page)!.name).toBe('A (other version)');
  });

  it('that comes while it is being read loses to nothing', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']), me = editor(page);
    host.outside('A.md', 'theirs\n');
    host.slow = 200;
    await wait(550); // the folder has been looked at, and the note is being read
    me.type('mine\n');
    await wait(4000);
    expect(me.text).toBe('mine\n');
    expect(host.text('A.md')).toBe('mine\n');
    expect(host.text('A (other version).md')).toBe('theirs\n');
  });

  it('that deletes the file leaves the note open, and what is typed makes it anew in the same place', async () => {
    const { host, page } = await start({ 'Work/A.md': 'one\n' }, ['Work/A.md']), me = editor(page);
    host.outside('Work/A.md', null);
    await wait();
    expect(message(page)).toBe('Somebody deleted the file of “A”. The note is still open here.');
    expect(me.tab()!.gone).toBe(true);
    page.get().toast!.act!();
    await wait();
    expect(host.text('Work/A.md')).toBe('one\n');
    host.outside('Work/A.md', null);
    await wait();
    me.type('two\n');
    await wait();
    expect(host.ids()).toEqual(['Work/A.md']);
    expect(host.text('Work/A.md')).toBe('two\n');
    expect(me.tab()!.gone).toBe(undefined);
  });

  it('that puts the file back is seen', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']), me = editor(page);
    host.outside('A.md', null);
    await wait();
    host.outside('A.md', 'back\n');
    await wait();
    expect(me.text).toBe('back\n');
    expect(me.tab()!.gone).toBe(undefined);
  });

  it('that renames or moves the file takes the note and its pin along', async () => {
    const { host, page } = await start({ 'A.md': 'one\n', 'B.md': 'b\n' }, ['A.md'], { pinned: ['A.md'] }), me = editor(page);
    host.movedOutside('A.md', 'Work/New name.md');
    await wait();
    expect(me.tab()).toMatchObject({ id: 'Work/New name.md', name: 'New name', folder: 'Work' });
    expect(page.get().pinned).toEqual(['Work/New name.md']);
    me.type('two\n');
    await wait();
    expect(host.ids()).toEqual(['B.md', 'Work/New name.md']);
  });
});

describe('the library', () => {
  it('saves a note before it moves it', async () => {
    const { host, page } = await start({ 'A.md': 'one\n', 'Work/B.md': 'b\n' }, ['A.md']), me = editor(page);
    me.type('two\n');
    void page.moveNote('A.md', 'Work');
    await wait();
    expect(host.ids()).toEqual(['Work/A.md', 'Work/B.md']);
    expect(host.text('Work/A.md')).toBe('two\n');
    expect(me.tab()).toMatchObject({ id: 'Work/A.md', folder: 'Work' });
  });

  it('takes open notes along when their folder is renamed, the new ones without a file too', async () => {
    const { host, page } = await start({ 'Work/A.md': 'one\n', 'Work/Deep/B.md': 'b\n' }, ['Work/A.md']), me = editor(page);
    page.newNote('Work/Deep');
    const fresh = editor(page);
    me.type('two\n');
    const done = page.renameFolder('Work', ' Job? ');
    await wait();
    expect(await done).toBe('Job');
    fresh.type('Hello\n');
    await wait();
    expect(host.ids()).toEqual(['Job/A.md', 'Job/Deep/B.md', 'Job/Deep/Hello.md']);
    expect(host.text('Job/A.md')).toBe('two\n');
    expect(page.get().library.folders).toEqual(['Job', 'Job/Deep']);
  });

  it('knows what a folder inside another is called now', async () => {
    const { page } = await start({ 'Work/Deep/B.md': 'b\n', 'Work/Other/C.md': 'c\n' });
    const done = page.renameFolder('Work/Deep', 'Other');
    await wait();
    expect(await done).toBe('Work/Other 2');
  });

  it('leaves open notes without a folder when that is removed', async () => {
    const { host, page } = await start({ 'Work/A.md': 'one\n' }, ['Work/A.md']), me = editor(page);
    page.newNote('Work');
    const fresh = editor(page);
    me.type('two\n');
    void page.removeFolder('Work');
    await wait();
    fresh.type('Hello\n');
    await wait();
    expect(host.ids()).toEqual(['A.md', 'Hello.md']);
    expect(host.text('A.md')).toBe('two\n');
    expect(page.get().library.folders).toEqual([]);
  });

  it('brings a deleted note back with its last words, its tab and its pin', async () => {
    const { host, page } = await start({ 'Work/A.md': 'one\n', 'B.md': 'b\n' }, ['Work/A.md', 'B.md'], { pinned: ['Work/A.md'] }), me = editor(page);
    me.type('two\n');
    void page.deleteNote('Work/A.md');
    await wait();
    expect(host.text('.trash/Work/A.md')).toBe('two\n');
    expect(names(page)).toEqual(['B']);
    expect(message(page)).toBe('Deleted “A”');
    page.get().toast!.act!();
    await wait();
    expect(host.ids()).toEqual(['B.md', 'Work/A.md']);
    expect(front(page)!.name).toBe('A');
    expect(page.get().pinned).toEqual(['Work/A.md']);
  });

  it('does not delete a note whose last words can not be saved', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']), me = editor(page);
    host.fails['notes.write'] = locked;
    me.type('two\n');
    void page.deleteNote('A.md');
    await wait();
    expect(host.ids()).toEqual(['A.md']);
    expect(names(page)).toEqual(['A']);
    expect(message(page)).toBe('It could not be deleted: what you wrote last is not saved yet.');
  });

  it('forgets what was pinned once the trash is empty', async () => {
    const { host, page } = await start({ 'A.md': 'one\n', 'B.md': 'b\n' }, [], { pinned: ['A.md', 'B.md'] });
    void page.deleteNote('A.md');
    await wait();
    void page.emptyTrash();
    await wait();
    expect(host.ids()).toEqual(['B.md']);
    expect(page.get().pinned).toEqual(['B.md']);
  });

  it('finds what was typed a moment ago, and says it when it can not search', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']);
    editor(page).type('brand new words\n');
    const found = page.search('NEW words \ud83d');
    await wait();
    expect(await found).toEqual([{ id: 'A.md', found: 'brand new words' }]);
    host.fails['notes.search'] = 'Broken.';
    void page.search('x');
    await wait();
    expect(message(page)).toBe('The search did not work: Broken.');
  });

  it('only gives those cards something new to draw whose note has changed', async () => {
    const { host, page } = await start({ 'A.md': 'one\n', 'B.md': 'b\n' }), before = page.get().library.notes;
    host.outside('A.md', 'two\n');
    await wait();
    const after = page.get().library.notes;
    expect(after.find((n) => n.id === 'B.md')).toBe(before.find((n) => n.id === 'B.md'));
    expect(after.find((n) => n.id === 'A.md')!.start).toBe('two\n');
  });
});

describe('when the window closes', () => {
  it('everything is saved, and it says so', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']), me = editor(page);
    me.type('last words\n');
    host.emit('leaving');
    await wait(100);
    expect(host.text('A.md')).toBe('last words\n');
    expect(host.of('window.saved').length).toBe(1);
    expect(host.of('window.stay').length).toBe(0);
    expect(host.remembered()).toEqual({ tabs: ['A.md'], active: 'A.md', pinned: [], sort: 'changed' });
  });

  it('a name that is still being typed counts', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']);
    vi.stubGlobal('document', { activeElement: { blur: () => page.nameTab(page.get().active!, 'Better') } });
    host.emit('leaving');
    await wait(100);
    expect(host.ids()).toEqual(['Better.md']);
    expect(host.remembered()!.tabs).toEqual(['Better.md']);
  });

  it('a slow drive gets the time it needs', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']), me = editor(page);
    host.slow = 1800;
    me.type('last words\n');
    host.emit('leaving');
    await wait(1200);
    host.emit('leaving'); // Windows shuts down as well
    expect(host.of('window.saved').length).toBe(0);
    await wait(8000);
    expect(host.text('A.md')).toBe('last words\n');
    expect(host.of('window.saved').length).toBe(1);
    expect(host.of('window.stay').length).toBe(0);
  });

  it('it comes back before the program loses its patience, and closes when it is asked again', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']), me = editor(page);
    host.slow = 14_000;
    me.type('last words\n');
    host.emit('leaving');
    await wait(11_000);
    expect(host.of('window.stay').length).toBe(0);
    await wait(2000);
    expect(host.of('window.stay').length).toBe(1);
    expect(message(page)).toBe('Your notes are still being saved. The drive takes its time.');
    await wait(60_000);
    expect(host.of('window.saved').length).toBe(0); // somebody may be writing in it again
    host.slow = 0;
    host.emit('leaving');
    await wait(100);
    expect(host.of('window.saved').length).toBe(1);
  });

  it('what is typed until the very end is saved as well', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']), me = editor(page);
    host.slow = 300;
    me.type('last words\n');
    host.emit('leaving');
    while (!host.of('notes.remember').length) await wait(50);
    me.type('last words, and some more\n'); // somebody wanted the window back in the meantime
    await wait(5000);
    expect(host.text('A.md')).toBe('last words, and some more\n');
    expect(host.of('window.saved').length).toBe(1);
  });

  it('what its own file does not take goes into another one', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']), me = editor(page);
    host.locked.add('A.md');
    me.type('last words\n');
    host.emit('leaving');
    await wait(100);
    expect(host.text('A (not saved).md')).toBe('last words\n');
    expect(host.of('window.saved').length).toBe(1);
    expect(host.remembered()!.tabs).toEqual(['A (not saved).md']);
  });

  it('it stays if nothing can be saved, and somebody has to say that it may go all the same', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' }, ['A.md']), me = editor(page);
    host.fails = { 'notes.write': 'There is not enough space on the disk.', 'notes.create': 'There is not enough space on the disk.', 'notes.remember': 'No.' };
    me.type('last words\n');
    host.emit('leaving');
    await wait(100);
    expect(host.of('window.saved').length).toBe(0);
    expect(host.of('window.stay').length).toBe(1);
    expect(page.get().toast).toMatchObject({ text: '“A” could not be saved: the drive is full.', label: 'Close anyway', stays: true });
    me.type('the very last words\n');
    page.get().toast!.act!();
    await wait(100);
    expect(host.of('window.saved').length).toBe(1);
    host.emit('leaving'); // it only counts once
    await wait(100);
    expect(host.of('window.saved').length).toBe(1);
  });

  it('a new note that is empty again does not come back', async () => {
    const { host, page } = await start({ 'A.md': 'one\n' });
    page.newNote();
    const me = editor(page);
    me.type('Oops');
    await wait();
    me.type('');
    host.emit('leaving');
    await wait(100);
    expect(host.ids()).toEqual(['.trash/Oops.md', 'A.md']);
    expect(host.remembered()!.tabs).toEqual([]);
  });
});

describe('when the window opens', () => {
  it('the notes come back as they were left, without those that are gone', async () => {
    const { page } = await start({ 'A.md': 'a\n', 'B.md': 'b\n' }, ['Gone.md', 'B.md', 'A.md'], { active: 'A.md', sort: 'name', pinned: ['B.md'] });
    expect(names(page)).toEqual(['B', 'A']);
    expect(front(page)).toMatchObject({ name: 'A', ready: true });
    expect(page.get()).toMatchObject({ sort: 'name', pinned: ['B.md'] });
  });

  it('it shows the library if the one in front is gone', async () => {
    const { page } = await start({ 'B.md': 'b\n' }, ['Gone.md', 'B.md']);
    expect(page.get().active).toBe(null);
    expect(names(page)).toEqual(['B']);
  });

  it('it shows the note it was opened for, or an empty one', async () => {
    vi.stubGlobal('location', { hash: '#Work%2FB%20%26%20c.md' });
    const one = await start({ 'A.md': 'a\n', 'Work/B & c.md': 'b\n' }, ['A.md']);
    await wait(10);
    expect(front(one.page)).toMatchObject({ name: 'B & c', ready: true });
    expect(names(one.page)).toEqual(['A', 'B & c']);
    vi.stubGlobal('location', { hash: '#new' });
    const other = await start({ 'A.md': 'a\n' }, ['A.md']);
    expect(front(other.page)).toMatchObject({ id: null, ready: true });
    vi.stubGlobal('location', { hash: '#%E0%A4%A' }); // broken
    expect((await start({ 'A.md': 'a\n' }, ['A.md'])).page.get().active).not.toBe(null);
  });

  it('what is asked for while it is still starting is not lost', async () => {
    const host = program({ 'A.md': 'a\n', 'B.md': 'b\n' });
    host.remember({ tabs: ['A.md'], active: 'A.md', pinned: [], sort: 'changed' });
    host.slow = 500;
    vi.resetModules();
    const page = await import('./notes');
    void page.startNotes();
    host.emit('showNote', 'B.md');
    await wait(100);
    host.emit('notes'); // nothing is known yet that could be compared
    await wait(3000);
    expect(front(page)).toMatchObject({ name: 'B', ready: true });
    expect(names(page)).toEqual(['A', 'B']);
  });

  it('a note that is asked for but gone is said, and no tab stays', async () => {
    const { host, page } = await start({ 'A.md': 'a\n' }, ['A.md']);
    host.emit('showNote', 'Gone.md');
    await wait();
    expect(message(page)).toBe('“Gone” is not there any more.');
    expect(names(page)).toEqual(['A']);
    expect(front(page)!.name).toBe('A');
  });

  it('the open notes are not forgotten if the folder can not be read', async () => {
    const host = program({ 'A.md': 'a\n' });
    host.remember({ tabs: ['A.md'], active: null, pinned: ['A.md'], sort: 'name' });
    host.fails['notes.list'] = 'The drive is not there.';
    vi.resetModules();
    const page = await import('./notes');
    void page.startNotes();
    await wait();
    page.togglePin('x');
    await wait();
    expect(host.remembered()).toEqual({ tabs: ['A.md'], active: null, pinned: ['A.md', 'x'], sort: 'name' });
    expect(message(page)).toBe('The notes could not be read: The drive is not there.');
  });
});

it('whatever happens, and in whatever order, nothing that was written is lost', async () => {
  const { SEED = 1, SEEDS = 60 } = import.meta.env; // more of them: SEEDS=5000 npx vitest run src/notes
  for (let seed = Number(SEED); seed < Number(SEED) + Number(SEEDS); seed++) {
    let state = seed * 7919, word = 0;
    const random = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 2 ** 32), pick = <T,>(from: T[]) => from[Math.floor(random() * from.length)];
    const { host, page } = await start({ 'A.md': 'a\n', 'B.md': 'b\n', 'Work/A.md': 'c\n', 'Work/Deep/D.md': 'd\n' }, ['A.md', 'Work/A.md']);
    const hands = new Map<string, ReturnType<typeof editor>>(), written: string[] = [], story: string[] = [];
    const fresh = () => { const w = `w${++word}w`; written.push(w); return w; };
    for (let i = 0; i < 45; i++) {
      const open = page.get().tabs.filter((t) => t.ready && !t.closing), { notes, folders } = page.get().library;
      for (const t of open) if (!hands.has(t.key)) hands.set(t.key, editor(page, t.key));
      const what = pick(['type', 'type', 'type', 'type', 'away', 'away', 'outside', 'open', 'open', 'show', 'close', 'close', 'new', 'name', 'rename', 'move', 'delete', 'undo', 'folder', 'unfolder', 'lock', 'free', 'free', 'slow', 'moved', 'wait', 'wait']);
      const outside = /outside|lock|moved/.test(what), ids = outside ? host.ids().filter((id) => !id.startsWith('.trash')) : notes.map((n) => n.id); // a card may show what is no longer so
      const tab = open.length ? pick(open) : undefined, id = ids.length ? pick(ids) : undefined;
      story.push(`${what} ${tab?.name ?? '-'} / ${id ?? '-'}`);
      if (what === 'type' && tab) { const me = hands.get(tab.key)!, w = fresh(); me.type(`${me.text.trimEnd()}\n${w}\n`); }
      if (what === 'away' && tab) { page.attach(tab.key, undefined); hands.delete(tab.key); }
      // Another program that writes at the end of a file has read it before, like an editor does, so nothing of ours is missing in it.
      if (what === 'outside' && id && !host.locked.has(id)) host.outside(id, `${host.text(id)!.trimEnd()}\n${fresh()}\n`);
      if (what === 'open' && id) void page.openNote(id);
      if (what === 'show') void page.show(tab?.key ?? null);
      if (what === 'close' && tab) void page.close(tab.key);
      if (what === 'new') page.newNote(pick(['', ...folders]));
      if (what === 'name' && tab) page.nameTab(tab.key, pick(['X', 'Y', '', 'a/b']));
      if (what === 'rename' && id) void page.renameNote(id, pick(['X', 'Y', 'Z']));
      if (what === 'move' && id) void page.moveNote(id, pick(['', ...folders]));
      if (what === 'delete' && id) void page.deleteNote(id);
      if (what === 'undo' && page.get().toast?.label === 'Undo') page.get().toast!.act!();
      if (what === 'folder' && folders.length) void page.renameFolder(pick(folders), pick(['F', 'G', 'Work']));
      if (what === 'unfolder' && folders.length) void page.removeFolder(pick(folders));
      if (what === 'lock' && id) host.locked.add(id);
      if (what === 'free') host.locked.clear();
      if (what === 'slow') host.slow = pick([0, 0, 50, 700]);
      if (what === 'moved' && id && !host.locked.has(id) && !host.files.has('Moved.md')) host.movedOutside(id, 'Moved.md');
      await wait(pick([0, 0, 20, 150, 500, 2000]));
    }
    if (random() < 0.5) host.locked.clear();
    host.slow = 0;
    host.emit('leaving');
    await wait(20_000);
    expect(host.of('window.saved').length, `seed ${seed} never closes:\n${story.join('\n')}`).toBeGreaterThan(0);
    const all = [...host.files.values()].map((f) => f.text).join('\n');
    expect(written.filter((w) => !all.includes(w)), `seed ${seed} loses words:\n${story.join('\n')}\n${JSON.stringify([...host.files].map(([id, f]) => [id, f.text]))}`).toEqual([]);
  }
}, 600_000);
