// The notes window in a real browser: everything a person does with it. The program is played by src/Ui/src/bridge/mockNotes.ts.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { startBrowser, wait } from './page.mjs';
import { address, startServer } from './setup.mjs';

const ALT = 1, CTRL = 2, SHIFT = 8;
let page, browser, stopServer, seed;

before(async () => {
  [stopServer, browser] = await Promise.all([startServer(), startBrowser(1000, 680)]);
  page = await browser.open('about:blank');
});
after(async () => { await browser?.close(); stopServer?.(); });

/** Opens the window with these notes, the newest first. "last" is what it remembers from the last time. */
async function start(files = {}, last = {}, hash = '') {
  if (seed) await page.send('Page.removeScriptToEvaluateOnNewDocument', seed);
  const memory = last.tabs && { active: last.tabs[0], pinned: [], sort: 'changed', ...last };
  seed = await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `
    Object.defineProperty(window, 'hostNotes', { configurable: true, set(notes) {
      Object.defineProperty(window, 'hostNotes', { value: notes });
      Object.entries(${JSON.stringify(files)}).forEach(([id, text], i) => {
        if (!id.startsWith('.trash')) notes.outside(id, text); // makes the folder as well
        notes.files.set(id, { text, changed: new Date(Date.now() - (i + 1) * 60000).toISOString() });
      });
      notes.remember(${JSON.stringify(memory)});
    } });` });
  page.problems.length = 0;
  await page.go('about:blank'); // or only the part behind the # would change
  await page.go(`${address}notes.html?plain${hash}`);
  await page.eval('while (!document.querySelector(".notes")) await new Promise((r) => setTimeout(r, 10)); return 1');
  if (last.tabs) await until(() => page.eval('!!document.querySelector(".note:not([hidden]) .writing, .trouble, .library-page:not([hidden])")'), 'the notes are there again');
  await page.leave();
}

// ---- looking ------------------------------------------------------------------------------------------------------------

async function until(good, what, ms = 5000) {
  let last;
  for (const end = Date.now() + ms; Date.now() < end; await wait(25)) if ((last = await good())) return last;
  assert.fail(`This did not happen: ${what}. ${JSON.stringify(last)}`);
}
/** Waits until this is what comes back. */
async function becomes(get, wanted) {
  let is;
  for (const end = Date.now() + 5000; Date.now() < end; await wait(25)) { is = await get(); if (JSON.stringify(is) === JSON.stringify(wanted)) return; }
  assert.deepEqual(is, wanted);
}
const visible = `(e) => e.offsetParent || getComputedStyle(e).position === 'fixed'`;
const texts = (selector) => page.eval(`[...document.querySelectorAll(${JSON.stringify(selector)})].filter(${visible}).map((e) => e.textContent)`);
const count = async (selector) => (await texts(selector)).length;
const cards = () => texts('.note-card h3');
const tabs = () => texts('.tab > span');
const front = async () => (await texts('.tab[aria-selected="true"] > span'))[0] ?? 'the library';
const status = async () => (await texts('.status span'))[0];
const message = async () => (await texts('.message'))[0] ?? null;
const files = () => page.eval('[...hostNotes.files.keys()].sort()');
const file = (id) => page.eval(`hostNotes.files.get(${JSON.stringify(id)})?.text ?? null`);
const calls = (method) => page.eval(`hostCalls.filter((c) => c[0] === '${method}').map((c) => c[1])`);
const run = (code) => page.eval(`${code}; return 1`);
const outside = (id, text) => run(`hostNotes.outside(${JSON.stringify(id)}, ${JSON.stringify(text)})`);
/** What has the keyboard. */
const focus = () => page.eval(`const e = document.activeElement; return e.id || e.getAttribute('aria-label') || (e.classList.contains('writing') ? 'the note' : e.tagName)`);
const selected = () => page.eval(`const e = document.activeElement; return e.value !== undefined ? e.value.slice(e.selectionStart, e.selectionEnd) : getSelection().toString()`);

// ---- doing --------------------------------------------------------------------------------------------------------------

/** Where an element is that can be seen, after scrolling to it. "wanted" is a part of what it says, or its place in the row. */
async function at(selector, wanted = 0) {
  const spot = await page.eval(`
    const all = [...document.querySelectorAll(${JSON.stringify(selector)})].filter(${visible}), wanted = ${JSON.stringify(wanted)};
    const e = typeof wanted === 'number' ? all.at(wanted) : all.find((e) => (e.getAttribute('aria-label') ?? e.textContent) === wanted) ?? all.find((e) => (e.getAttribute('aria-label') ?? e.textContent).includes(wanted));
    if (!e) return null;
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = e.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, left: r.left, right: r.right, top: r.top, bottom: r.bottom }`);
  assert.ok(spot, `There is no ${selector} "${wanted}": ${JSON.stringify(await texts(selector))}`);
  return spot;
}
async function click(selector, wanted, { button = 'left', keys = 0 } = {}) {
  const { x, y } = await at(selector, wanted);
  await page.click(x, y, button, keys);
}
const menu = async (selector, wanted, ...entries) => {
  await click(selector, wanted, { button: 'right' });
  for (const entry of entries) await click('.popup button', entry);
};
const codes = { Enter: 13, Tab: 9, Escape: 27, Delete: 46, Backspace: 8, End: 35, Home: 36, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, F3: 114 };
async function press(key, modifiers = 0) {
  const letter = key.length === 1, e = { key, code: letter ? (/\d/.test(key) ? `Digit${key}` : `Key${key.toUpperCase()}`) : key, windowsVirtualKeyCode: letter ? key.toUpperCase().charCodeAt(0) : codes[key], modifiers };
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', ...e, ...(key === 'Enter' && { text: '\r' }) });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...e });
}
/** As at the keyboard: letter by letter. A line break is the Enter key. */
async function type(text) {
  for (const letter of text) await (letter === '\n' ? press('Enter') : page.type(letter));
}
/** Selects these words in the note, as with the mouse. */
async function select(words) {
  assert.ok(await page.eval(`
    const parts = document.createTreeWalker(document.querySelector('.note:not([hidden]) .writing'), NodeFilter.SHOW_TEXT);
    for (let part; (part = parts.nextNode());) {
      const from = part.data.indexOf(${JSON.stringify(words)});
      if (from < 0) continue;
      getSelection().setBaseAndExtent(part, from, part, from + ${words.length});
      return true;
    }
    return false`), `"${words}" is not in the note`);
  await page.eval('await new Promise(requestAnimationFrame); return 1');
}
const behind = async (words) => { await select(words); await press('ArrowRight'); await page.eval('await new Promise(requestAnimationFrame); return 1'); };
const data = (kinds) => `const data = new DataTransfer(); for (const [kind, text] of Object.entries(${JSON.stringify(kinds)})) data.setData(kind, text);`;
const picture = `new File([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))], 'dot.png', { type: 'image/png' })`;
/** Pastes this by hand, because the clipboard belongs to whoever sits at this computer. */
const paste = (kinds, more = '') => run(`${data(kinds)} ${more}; document.querySelector('.note:not([hidden]) .writing').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))`);
/** Drops files on something, and says whether the page took them or left them to the browser. */
const drop = (selector, made) => page.eval(`
  const data = new DataTransfer(), over = document.querySelector(${JSON.stringify(selector)}), { x, y, width, height } = over.getBoundingClientRect();
  for (const one of [${made}]) data.items.add(one);
  const send = (type) => !over.dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true, clientX: x + width / 2, clientY: y + height / 2 }));
  return send('dragover') && send('drop')`);
async function drag(from, to) {
  await page.send('Input.setInterceptDrags', { enabled: true });
  const held = new Promise((r) => page.listen((m) => { if (m.method === 'Input.dragIntercepted') r(m.params.data); }));
  await page.move(from.x, from.y);
  await page.down();
  for (let i = 1; i < 6; i++) await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x + 4 * i, y: from.y + 2 * i, button: 'left', buttons: 1 });
  const load = await Promise.race([held, wait(3000)]);
  assert.ok(load, 'nothing was picked up');
  for (const type of ['dragEnter', 'dragOver', 'drop']) await page.send('Input.dispatchDragEvent', { type, x: to.x, y: to.y, data: load });
  await page.up();
  await page.send('Input.setInterceptDrags', { enabled: false });
}
/** Opens a note from the library and puts the cursor at its end. */
async function open(name) {
  await click('.note-card h3', name);
  await until(() => page.eval('!!document.querySelector(".note:not([hidden]) .writing")'), `${name} opens`);
  await press('End', CTRL);
}
/** A new note with this in it. */
async function write(text = '') {
  await press('n', CTRL);
  await until(async () => (await focus()) === 'the note', 'the cursor is in the new note');
  await type(text);
}
const quiet = () => assert.deepEqual(page.problems, []);

// -------------------------------------------------------------------------------------------------------------------------

const some = { 'Shopping.md': '# Shopping\n\n- [ ] Milk\n- [x] Bread\n', 'Work/Plan.md': 'First the plan, then the work.\n', 'Work/Deep/Old.md': 'An old plan\n', 'Films.md': '- Arrival\n- Kiki\n' };

describe('the library', () => {
  test('shows every note on a card: its name, how it begins, when it was written and where it is', async () => {
    await start(some);
    assert.deepEqual(await cards(), ['Shopping', 'Plan', 'Old', 'Films']);
    assert.match((await texts('.note-card small'))[1], /^Today, \d\d:\d\dWork$|^Yesterday, \d\d:\d\dWork$/);
    assert.equal(await count('.note-card .tasks li'), 2);
    assert.deepEqual(await texts('.note-card h1'), [], 'a heading that only says the name once more is left out');
    assert.equal(await focus(), 'search');
    quiet();
  });

  test('says so when there is nothing yet', async () => {
    await start();
    assert.match((await texts('.nothing'))[0], /^No notes here yet/);
  });

  test('the search finds notes that hold every word, and marks them', async () => {
    await start(some);
    await type('PLAN old');
    await becomes(cards, ['Old']);
    assert.deepEqual(await texts('.note-card mark'), ['Old', 'old', 'plan']);
    await press('Escape');
    await becomes(cards, ['Shopping', 'Plan', 'Old', 'Films']);
    await type('nowhere');
    await until(async () => (await texts('.nothing'))[0] === 'Nothing found for “nowhere”.', 'it says that nothing was found');
  });

  test('the search follows what changes meanwhile', async () => {
    await start(some);
    await type('kiki');
    await becomes(cards, ['Films']);
    await outside('Films.md', 'Nothing left\n');
    await outside('Work/Plan.md', 'Kiki has a plan\n');
    await becomes(cards, ['Plan']);
  });

  test('Ctrl+F and Ctrl+K go to the search, from an open note as well', async () => {
    await start(some);
    await run('document.activeElement.blur()');
    await press('f', CTRL);
    assert.equal(await focus(), 'search');
    await open('Films');
    await press('k', CTRL);
    await becomes(focus, 'search');
    assert.equal(await front(), 'the library');
  });

  test('a folder shows its notes and those further inside, and a new one goes there', async () => {
    await start(some);
    assert.deepEqual(await texts('.place'), ['All notes4', 'Work2', 'Deep1', '+ New folder']);
    await click('.place', 'Work');
    await becomes(cards, ['Plan', 'Old']);
    await click('.place', 'Deep');
    await becomes(cards, ['Old']);
    await click('.library-page .button', 'New note');
    await until(async () => (await focus()) === 'the note', 'the cursor is in it');
    await type('Inside');
    await until(async () => (await files()).includes('Work/Deep/Inside.md'), 'it is saved in the folder');
  });

  test('a new folder gets its name where it stands', async () => {
    await start(some);
    await click('.place', '+ New folder');
    await type('Recipes');
    await press('Enter');
    await until(async () => (await texts('.place[aria-current]'))[0] === 'Recipes0', 'it is there and open');
    await click('.place', '+ New folder');
    await type('Not this one');
    await press('Escape');
    await until(async () => (await count('.name-edit')) === 0, 'the field is gone');
    assert.deepEqual(await texts('.place'), ['All notes4', 'Recipes0', 'Work2', 'Deep1', '+ New folder']);
  });

  test('a folder is renamed and stays the one that is shown, whatever becomes of the name', async () => {
    await start(some);
    await click('.place', 'Work');
    await menu('.place', 'Work', 'Rename…');
    assert.equal(await selected(), 'Work');
    await type('Job/s: all');
    await press('Enter');
    await until(async () => (await texts('.place[aria-current]'))[0] === 'Job s all2', 'its new name shows');
    assert.deepEqual(await cards(), ['Plan', 'Old']);
    assert.deepEqual(await files(), ['Films.md', 'Job s all/Deep/Old.md', 'Job s all/Plan.md', 'Shopping.md']);
    await menu('.place', 'Deep', 'Rename…');
    assert.equal(await selected(), 'Deep');
    await type('Deeper');
    await press('Enter');
    await until(async () => (await files()).includes('Job s all/Deeper/Old.md'), 'the one inside keeps its place');
  });

  test('a folder is removed, and its notes are kept', async () => {
    await start(some);
    await click('.place', 'Work');
    await menu('.place', 'Work', 'Remove the folder');
    await becomes(files, ['Films.md', 'Old.md', 'Plan.md', 'Shopping.md']);
    await becomes(cards, ['Shopping', 'Plan', 'Old', 'Films']);
  });

  test('notes stay at the top if somebody wants that, and are sorted by name', async () => {
    await start({ 'Part 10.md': 'x', 'part 9.md': 'x', 'Äpfel.md': 'x', 'Zoo.md': 'x' });
    await menu('.note-card', 'Zoo', 'Keep at the top');
    await becomes(cards, ['Zoo', 'Part 10', 'part 9', 'Äpfel']);
    await run(`const s = document.querySelector('[aria-label="Order"]'); s.value = 'name'; s.dispatchEvent(new Event('change', { bubbles: true }))`);
    await becomes(cards, ['Zoo', 'Äpfel', 'part 9', 'Part 10']);
    await menu('.note-card', 'Zoo', 'Unpin');
    await becomes(cards, ['Äpfel', 'part 9', 'Part 10', 'Zoo']);
    await until(async () => (await calls('notes.remember')).at(-1)?.page.sort === 'name', 'the order is remembered');
  });

  test('a note is renamed on its card, or not after all', async () => {
    await start(some);
    await menu('.note-card', 'Films', 'Rename…');
    assert.equal(await selected(), 'Films');
    await type('Cinema');
    await press('Escape');
    await becomes(cards, ['Shopping', 'Plan', 'Old', 'Films']);
    await menu('.note-card', 'Films', 'Rename…');
    await type('Cinema?');
    await press('Enter');
    await until(async () => (await files()).includes('Cinema.md'), 'the file has the new name');
    await becomes(cards, ['Shopping', 'Plan', 'Old', 'Cinema']);
  });

  test('a note is moved to a folder by its menu, and out of it again', async () => {
    await start(some);
    await menu('.note-card', 'Films', 'Move to a folder', 'Work/Deep');
    await until(async () => (await files()).includes('Work/Deep/Films.md'), 'it is in the folder');
    await menu('.note-card', 'Films', 'Move to a folder', 'No folder');
    await until(async () => (await files()).includes('Films.md'), 'it is out again');
  });

  test('a note is moved by dragging it onto a folder', async () => {
    await start(some);
    await drag(await at('.note-card h3', 'Films'), await at('.place', 'Work'));
    await until(async () => (await files()).includes('Work/Films.md'), 'it is in the folder');
    assert.equal(await count('.place[data-over]'), 0);
    await drag(await at('.note-card h3', 'Films'), await at('.place', 'All notes'));
    await until(async () => (await files()).includes('Films.md'), 'it is out again');
  });

  test('a deleted note comes back with Undo', async () => {
    await start(some);
    await menu('.note-card', 'Films', 'Delete');
    await until(async () => (await files()).includes('.trash/Films.md'), 'it is in the trash');
    assert.equal(await message(), 'Deleted “Films”Undo');
    await click('.message button');
    await until(async () => (await files()).includes('Films.md'), 'it is back');
    await becomes(cards, ['Shopping', 'Plan', 'Old', 'Films']);
    assert.equal(await front(), 'the library');
    await run(`[...document.querySelectorAll('.note-card')].at(-1).focus()`);
    await press('Delete');
    await until(async () => (await files()).includes('.trash/Films.md'), 'the Delete key does the same');
  });

  test('the trash gives notes back, and is only emptied after a question', async () => {
    await start({ ...some, '.trash/One.md': 'one\n', '.trash/Work/Two.md': 'two\n', '.trash/Three.md': 'three\n' });
    await click('.place', 'Deleted');
    await becomes(cards, ['One', 'Two', 'Three']);
    await click('.note-card', 'One');
    await until(async () => (await files()).includes('One.md'), 'a click brings it back');
    await becomes(cards, ['Two', 'Three']);
    await run(`document.querySelector('.note-card').focus()`);
    await press('Enter');
    await until(async () => (await files()).includes('Work/Two.md'), 'and so does Enter');
    assert.deepEqual(await tabs(), [], 'nothing opens that lies in the trash');
    await click('.library-page header .button', 'Delete for good');
    assert.ok((await files()).includes('.trash/Three.md'), 'nothing is gone before the answer');
    await click('.popup button', 'Keep');
    assert.ok((await files()).includes('.trash/Three.md'));
    await click('.library-page header .button', 'Delete for good');
    await click('.popup button', 'Delete for good');
    await until(async () => !(await files()).some((f) => f.startsWith('.trash')), 'the trash is empty');
    await becomes(() => texts('.place[aria-current]'), ['All notes6']);
  });
});

describe('open notes', () => {
  const three = { 'A.md': 'a\n', 'B.md': 'b\n', 'C.md': 'c\n' }, all = { tabs: ['A.md', 'B.md', 'C.md'] };

  test('open from their cards, and only once', async () => {
    await start(three);
    await open('B');
    await click('.home');
    await open('C');
    await click('.home');
    await open('B');
    assert.deepEqual(await tabs(), ['B', 'C']);
    assert.equal(await front(), 'B');
    assert.equal(await focus(), 'the note');
    quiet();
  });

  test('are gone through with the keys', async () => {
    await start(three, all);
    const seen = [];
    for (let i = 0; i < 5; i++) { seen.push(await front()); await press('Tab', CTRL); }
    assert.deepEqual(seen, ['A', 'B', 'C', 'the library', 'A']);
    await press('Tab', CTRL | SHIFT);
    assert.equal(await front(), 'A');
    await press('3', CTRL);
    assert.equal(await front(), 'C');
    await press('9', CTRL);
    assert.equal(await front(), 'C');
  });

  test('close with their button, the middle button and Ctrl+W', async () => {
    await start(three, all);
    await click('.tab', 'B', { button: 'middle' });
    await becomes(tabs, ['A', 'C']);
    assert.equal(await front(), 'A');
    await click('.tab[aria-selected="true"] button');
    await becomes(tabs, ['C']);
    assert.equal(await front(), 'C');
    await press('w', CTRL);
    await becomes(tabs, []);
    assert.equal(await front(), 'the library');
    assert.deepEqual(await files(), ['A.md', 'B.md', 'C.md']);
    await until(async () => (await calls('notes.remember')).at(-1)?.page.tabs.length === 0, 'and that is remembered');
  });

  test('change places by dragging', async () => {
    await start(three, all);
    await drag(await at('.tab', 'A'), await at('.tab', 'C'));
    await becomes(tabs, ['B', 'C', 'A']);
    await drag(await at('.tab', 'A'), await at('.tab', 'B'));
    await becomes(tabs, ['A', 'B', 'C']);
    await until(async () => (await calls('notes.remember')).at(-1)?.page.tabs.join() === 'A.md,B.md,C.md', 'the order is remembered');
  });

  test('have a menu', async () => {
    await start(three, all);
    await menu('.tab', 'B', 'Show in Explorer');
    assert.deepEqual(await calls('notes.reveal'), [{ id: 'B.md' }]);
    await menu('.tab', 'B', 'Close the others');
    await becomes(tabs, ['B']);
    await menu('.tab', 'B', 'Delete the note');
    await becomes(tabs, []);
    await click('.message button', 'Undo');
    await becomes(tabs, ['B']);
    assert.deepEqual(await files(), ['A.md', 'B.md', 'C.md']);
  });

  test('are there again the next time, without those that are gone', async () => {
    await start(three, { tabs: ['B.md', 'Gone.md', 'A.md'], active: 'A.md', pinned: ['C.md'] });
    assert.deepEqual(await tabs(), ['B', 'A']);
    assert.equal(await front(), 'A');
    await press('k', CTRL);
    await becomes(cards, ['C', 'A', 'B']);
  });

  test('can be asked for by the program', async () => {
    await start(three, {}, '#B.md');
    await until(async () => (await front()) === 'B', 'the one it was opened for');
    await run(`emitHost('showNote', 'C.md')`);
    await until(async () => (await front()) === 'C', 'another one later');
    await run(`emitHost('showNote', 'new')`);
    await until(async () => (await front()) === 'New note', 'and a new one');
    await start(three, all, '#new');
    assert.deepEqual([await front(), await tabs()], ['New note', ['A', 'B', 'C', 'New note']]);
  });
});

describe('writing', () => {
  test('a new note is saved at once and called after its first line', async () => {
    await start();
    await write('# My plan');
    await until(async () => (await files())[0] === 'My plan.md', 'it has a file');
    await type('\nSome text');
    await until(async () => (await file('My plan.md')) === '# My plan\n\nSome text\n', 'all of it is saved');
    assert.deepEqual([await tabs(), await status()], [['My plan'], 'Saved']);
    await press('n', CTRL);
    assert.deepEqual(await tabs(), ['My plan', 'New note']);
    await press('w', CTRL);
    await becomes(tabs, ['My plan']);
    assert.deepEqual(await files(), ['My plan.md'], 'one that stays empty leaves nothing behind');
    quiet();
  });

  test('the name can be typed, taken back and left out', async () => {
    await start({ 'A.md': 'first line\n' }, { tabs: ['A.md'] });
    await click('.note-title');
    await press('a', CTRL);
    await type('Wrong');
    await press('Escape');
    assert.equal(await page.eval(`document.querySelector('.note-title').value`), 'A');
    assert.equal(await focus(), 'the note');
    await click('.note-title');
    await press('a', CTRL);
    await type('A: better/name');
    await press('Enter');
    await until(async () => (await files())[0] === 'A better name.md', 'the file has the new name');
    await becomes(tabs, ['A better name']);
    await until(async () => (await page.eval(`document.querySelector('.note-title').value`)) === 'A better name', 'and so does the field');
    await click('.note-title');
    await press('a', CTRL);
    await press('Backspace');
    await press('Enter');
    await until(async () => (await files())[0] === 'first line.md', 'without a name, the first line counts');
  });

  test('every button for words', async () => {
    await start({ 'A.md': 'one two three four\n' }, { tabs: ['A.md'] });
    for (const [word, button] of [['one', 'Bold'], ['two', 'Italic'], ['three', 'Strike through'], ['four', 'Code in a line']]) {
      await select(word);
      await click('.tool', button);
      assert.equal(await page.eval(`document.querySelector('.tool[aria-label="${button}"]').getAttribute('aria-pressed')`), 'true');
    }
    await until(async () => (await file('A.md')) === '**one** *two* ~~three~~ `four`\n', 'all are saved');
    await select('one');
    await press('b', CTRL);
    await select('two');
    await press('i', CTRL);
    await until(async () => (await file('A.md')) === 'one two ~~three~~ `four`\n', 'the keys take them back');
  });

  test('every button for whole lines', async () => {
    const wanted = { List: '- text\n', 'Numbered list': '1. text\n', 'To-do list': '- [ ] text\n', Quote: '> text\n', 'Code block': '```\ntext\n```\n' };
    await start({ 'A.md': 'text\n' }, { tabs: ['A.md'] });
    for (const [button, text] of Object.entries(wanted)) {
      await select('text');
      await click('.tool', button);
      await until(async () => (await file('A.md')) === text, button);
      await click('.tool', button);
      await until(async () => (await file('A.md')) === 'text\n', `${button} once more`);
    }
    for (const level of [1, 2, 3, 0]) {
      await run(`const s = document.querySelector('.note [aria-label="Style"]'); s.value = '${level}'; s.dispatchEvent(new Event('change', { bubbles: true }))`);
      await until(async () => (await file('A.md')) === `${'#'.repeat(level)} text\n`.trimStart(), `heading ${level}`);
    }
    await behind('text');
    await click('.tool', 'Line');
    await type('below');
    await until(async () => (await file('A.md')) === 'text\n\n---\n\nbelow\n', 'a line across');
  });

  test('the signs of Markdown work while they are typed', async () => {
    await start();
    await write('# Title\nSome **bold** and *slanted* and `code` words\n- one\ntwo\n\n1. first\n\n[ ] to do\n\n> said\n\n');
    await type('```js\nlet x = 1;');
    await until(async () => (await file('Title.md'))?.includes('let x'), 'it is saved');
    await wait(500);
    assert.equal(await file('Title.md'), '# Title\n\nSome **bold** and *slanted* and `code` words\n\n- one\n- two\n\n1. first\n\n- [ ] to do\n\n> said\n\n```js\nlet x = 1;\n```\n');
  });

  test('lists go in with Tab and out with Shift+Tab', async () => {
    await start({ 'A.md': '- one\n- two\n' }, { tabs: ['A.md'] });
    await behind('two');
    await press('Tab');
    await until(async () => (await file('A.md')) === '- one\n  - two\n', 'it went in');
    await press('Tab', SHIFT);
    await until(async () => (await file('A.md')) === '- one\n- two\n', 'and out');
    await type('\nthree\n\nafter');
    await until(async () => (await file('A.md')) === '- one\n- two\n- three\n\nafter\n', 'Enter in an empty line ends the list');
  });

  test('a box is ticked off with a click', async () => {
    await start({ 'A.md': '- [ ] one\n- [x] two\n' }, { tabs: ['A.md'] });
    await click('.writing input[type="checkbox"]', 0);
    await until(async () => (await file('A.md')) === '- [x] one\n- [x] two\n', 'ticked');
    await click('.writing input[type="checkbox"]', 1);
    await until(async () => (await file('A.md')) === '- [x] one\n- [ ] two\n', 'and not');
  });

  test('a table grows and shrinks', async () => {
    await start();
    await write();
    await click('.tool', 'Table');
    await type('Name');
    await press('Tab');
    await type('Size');
    await press('Tab'); await press('Tab');
    await type('a|b');
    await until(async () => (await file('Name Size.md')) === '| Name | Size |     |\n| ---- | ---- | --- |\n| a\\|b |      |     |\n|      |      |     |\n', 'it is saved');
    await click('.table-tools button', 'Add a row');
    await click('.table-tools button', 'Delete the row');
    await click('.table-tools button', 'Delete the column');
    await until(async () => (await file('Size.md')) === '| Size |     |\n| ---- | --- |\n|      |     |\n|      |     |\n', 'a row came and went, and a column went');
    await click('.table-tools button', 'Add a column');
    await until(async () => (await page.eval(`document.querySelectorAll('.writing th').length`)) === 3, 'a column came');
    await click('.table-tools button', 'Delete the table');
    await until(async () => (await count('.table-tools')) === 0, 'the table is gone, and its buttons');
  });

  test('code pasted into a table stays in its cell', async () => {
    await start({ 'A.md': '| a | b |\n| - | - |\n| x | y |\n' }, { tabs: ['A.md'] });
    await behind('x');
    await paste({ 'text/plain': '\nconst a = 1;\nconst b = 2;\n# no heading\n' });
    await until(async () => /const a = 1;<br>const b = 2;<br>\\# no heading/.test(await file('A.md')), 'the lines are in the cell');
    assert.equal((await file('A.md')).trimEnd().split('\n').length, 3);
  });

  test('links are made, changed, opened and removed', async () => {
    await start({ 'Work/A.md': 'see here, B\n', 'Work/B 1.md': 'b\n' }, { tabs: ['Work/A.md'] });
    await select('here');
    await click('.tool', 'Link');
    await type('example.com/x');
    await press('Enter');
    await until(async () => (await file('Work/A.md')) === 'see [here](https://example.com/x), B\n', 'it is a link');
    await click('.writing a', 'here', { keys: CTRL });
    assert.deepEqual(await calls('link.open'), [{ url: 'https://example.com/x' }]);
    await select('here');
    await click('.tool', 'Link');
    assert.equal(await selected() || await page.eval('document.activeElement.value'), 'https://example.com/x');
    await click('.link-card button', 'Remove');
    await until(async () => (await file('Work/A.md')) === 'see here, B\n', 'it is none any more');
    await select('B');
    await click('.tool', 'Link');
    await type('./B%201.md');
    await press('Enter');
    await until(async () => (await file('Work/A.md')).includes('[B](./B%201.md)'), 'a link to another note');
    await click('.writing a', 'B', { keys: CTRL });
    await until(async () => (await front()) === 'B 1', 'opens that');
    await run(`emitHost('showNote', 'Work/A.md')`);
    await until(async () => (await front()) === 'A', 'back');
    await select('B');
    await click('.tool', 'Link');
    await press('a', CTRL);
    await type('100%.md');
    await press('Enter');
    await click('.writing a', 'B', { keys: CTRL });
    await until(async () => (await message())?.startsWith('There is no note “100%.md”.'), 'one that leads nowhere says so');
    quiet();
  });

  test('looking at a note does not change its file, however it was written', async () => {
    const odd = { 'A.md': 'Title\n=====\n\n* one\n* two', 'B.md': '```\ncode\n```', 'C.md': '|a|b|\n|-|-|\n|1|2|\r\n' };
    await start(odd, { tabs: Object.keys(odd) });
    for (const name of ['A', 'B', 'C']) {
      await click('.tab', name);
      await until(() => page.eval("const note = document.querySelector('.note:not([hidden]) .writing'); note?.focus(); return !!note"), 'the note is there');
      await wait(150); // in time for the next key: at the very top, ArrowUp makes room above a block of code
      await press('End', CTRL);
      await press('ArrowUp');
      await click('.tool', 'Markdown');
      assert.equal(await page.eval(`document.querySelector('.note:not([hidden]) .source').value`), odd[`${name}.md`].replace('\r\n', '\n'));
      await click('.tool', 'Markdown');
    }
    await wait(700);
    await press('w', CTRL);
    await becomes(tabs, ['A', 'B']);
    assert.deepEqual(await calls('notes.write'), []);
  });

  test('Undo goes back to how the note was opened, and never further', async () => {
    await start({ 'A.md': 'as it was\n' }, { tabs: ['A.md'] });
    await press('z', CTRL);
    assert.deepEqual(await texts('.writing'), ['as it was']);
    await behind('was');
    await type(' and more');
    for (let i = 0; i < 6; i++) await press('z', CTRL);
    assert.deepEqual(await texts('.writing'), ['as it was']);
    await press('z', CTRL | SHIFT);
    await until(async () => (await file('A.md')) === 'as it was and more\n', 'and forward again');
  });

  test('how much is in it is counted', async () => {
    await start({ 'A.md': '# One two\n\nthree, four-five\n\n```\nsix\n```\n' }, { tabs: ['A.md'] });
    await becomes(() => texts('.status span'), ['Saved', '5 words']);
    await behind('two');
    await type(' and');
    await until(async () => (await texts('.status span'))[1] === '6 words', 'it is counted again');
  });

  test('a note moves to another folder at the lower edge', async () => {
    await start({ 'A.md': 'a\n', 'Work/B.md': 'b\n' }, { tabs: ['A.md'] });
    await run(`const s = document.querySelector('.status select'); s.value = 'Work'; s.dispatchEvent(new Event('change', { bubbles: true }))`);
    await until(async () => (await files()).includes('Work/A.md'), 'it is there');
    await behind('a');
    await type('b');
    await until(async () => (await file('Work/A.md')) === 'ab\n', 'and is saved there');
  });
});

describe('what goes wrong', () => {
  test('a note that another program holds on to is never shown as empty', async () => {
    await start({ 'A.md': 'important\n' });
    await run(`hostNotes.locked.add('A.md')`);
    await click('.note-card', 'A');
    await until(async () => (await texts('.trouble p'))[0] === '“A” can’t be opened right now: another program is using it.', 'it says why');
    assert.equal(await count('.writing'), 0);
    await click('.trouble button', 'Try again');
    await wait(150);
    assert.equal(await count('.trouble'), 1);
    await run('hostNotes.locked.clear()');
    await click('.trouble button', 'Try again');
    await becomes(() => texts('.writing'), ['important']);
    assert.equal(await file('A.md'), 'important\n');
  });

  test('what can not be saved stays on the screen, and is saved once that works', async () => {
    await start({ 'A.md': 'a\n' }, { tabs: ['A.md'] });
    await run(`hostNotes.locked.add('A.md')`);
    await behind('a');
    await type('bc');
    await until(async () => (await message())?.startsWith('“A” could not be saved yet: another program is using it.'), 'it says so');
    assert.equal(await status(), 'Not saved');
    await run('hostNotes.locked.clear()');
    await press('s', CTRL);
    await until(async () => (await file('A.md')) === 'abc\n' && (await message()) === null, 'it is saved, and the message is gone');
  });

  test('a note that can not be saved when it is closed goes into another file', async () => {
    await start({ 'A.md': 'a\n' }, { tabs: ['A.md'] });
    await run(`hostNotes.locked.add('A.md')`);
    await behind('a');
    await type('bc');
    await press('w', CTRL);
    assert.deepEqual(await tabs(), []);
    await until(async () => (await file('A (not saved).md')) === 'abc\n', 'nothing is lost');
    assert.match(await message(), /What you wrote is now in “A \(not saved\)”/);
  });

  test('a change from outside shows, and the cursor stays where it was', async () => {
    await start({ 'A.md': 'one\n\ntwo\n' }, { tabs: ['A.md'] });
    await behind('two');
    await outside('A.md', 'zero\n\none\n\ntwo\n');
    await until(async () => (await texts('.writing p')).join() === 'zero,one,two', 'it shows');
    await type('!');
    await until(async () => (await file('A.md')) === 'zero\n\none\n\ntwo!\n', 'what is typed goes on in the same place');
    await press('z', CTRL);
    await until(async () => (await file('A.md')) === 'zero\n\none\n\ntwo\n', 'Undo only takes back what was typed here');
  });

  test('if two write at the same time, both are kept', async () => {
    await start({ 'A.md': 'a\n' }, { tabs: ['A.md'] });
    await behind('a');
    await type(' mine');
    await outside('A.md', 'theirs\n');
    await until(async () => (await file('A.md')) === 'a mine\n' && (await file('A (other version).md')) === 'theirs\n', 'both are there');
    await until(async () => (await message())?.startsWith('Another program changed “A” at the same time.'), 'and it says so');
    assert.deepEqual(await texts('.writing'), ['a mine']);
    await click('.message button', 'Open that one');
    await until(async () => (await texts('.writing')).join() === 'theirs', 'the other one opens');
  });

  test('a file that somebody deletes can be made again', async () => {
    await start({ 'A.md': 'a\n', 'B.md': 'b\n' }, { tabs: ['A.md'] });
    await outside('A.md', null);
    await until(async () => (await message())?.startsWith('Somebody deleted the file of “A”.'), 'it says so');
    assert.deepEqual([await status(), await texts('.writing')], ['Its file is gone', ['a']]);
    await click('.message button', 'Save it again');
    await until(async () => (await file('A.md')) === 'a\n' && (await status()) === 'Saved', 'it is there again');
  });
});

describe('code', () => {
  const python = 'def greet(name):\n    print(f"Hello {name}")\n    return True\n', language = async () => (await page.eval(`[...document.querySelectorAll('.code-language')].map((s) => s.selectedOptions[0].text)`)).at(-1);

  test('from an editor becomes a block, and what language it is gets recognised', async () => {
    await start();
    await write('Script\n');
    await paste({ 'text/plain': python });
    await until(async () => (await file('Script.md')) === `Script\n\n\`\`\`\n${python}\`\`\`\n`, 'it is a block');
    assert.equal(await language(), 'Python (detected)');
    assert.ok((await count('.writing .hljs-keyword')) >= 2);
    await type('after');
    await until(async () => (await file('Script.md')).endsWith('```\n\nafter\n') || (await file('Script.md')).includes('after'), 'writing goes on');
    quiet();
  });

  test('from Visual Studio Code brings its language along', async () => {
    await start();
    await write('Page\n');
    await paste({ 'text/plain': 'type A = {\n  b: number;\n};', 'vscode-editor-data': '{"version":1,"mode":"typescriptreact"}', 'text/html': '<div style="color:#fff"><div><span>type A = {</span></div></div>' });
    await until(async () => (await file('Page.md'))?.includes('```typescript\ntype A = {\n  b: number;\n};\n```\n'), 'the language is written down');
    assert.equal(await language(), 'TypeScript');
  });

  test('gets its language by hand, and that is saved', async () => {
    await start({ 'A.md': '```\nx = 1\n```\n' }, { tabs: ['A.md'] });
    const choose = (id) => run(`const s = document.querySelector('.code-language'); s.value = '${id}'; s.dispatchEvent(new Event('change', { bubbles: true }))`);
    await choose('ruby');
    await until(async () => (await file('A.md')) === '```ruby\nx = 1\n```\n', 'it is written down');
    await choose('');
    await until(async () => (await file('A.md')) === '```\nx = 1\n```\n', 'and taken back');
    await outside('A.md', '```klingon\nx = 1\n```\n');
    await until(async () => (await language()) === 'klingon', 'one that nobody knows stays');
  });

  test('is coloured while it is typed, and keeps its indentation', async () => {
    await start();
    await write('Code\n```cs\npublic class A\n{\n');
    await press('Tab');
    await type('int x;\nint y;');
    await until(async () => (await file('Code.md')) === 'Code\n\n```cs\npublic class A\n{\n    int x;\n    int y;\n```\n', 'the next line starts where the one before it did');
    assert.ok((await texts('.writing .hljs-keyword')).includes('public'));
  });

  test('of a thousand lines keeps its colours, and those of what is typed follow', async () => {
    const long = Array.from({ length: 1000 }, (_, i) => `var a${i} = "text"; // ${i}`).join('\n');
    await start({ 'A.md': `\`\`\`csharp\n${long}\n\`\`\`\n` }, { tabs: ['A.md'] });
    const strings = () => page.eval(`document.querySelectorAll('.writing .hljs-string').length`);
    assert.equal(await strings(), 1000);
    await behind('var');
    await type(' b = "new"; var');
    assert.equal(await strings(), 1000, 'the others only move along');
    assert.deepEqual((await texts('.writing .hljs-string')).slice(0, 2), ['"text"', '"text"']);
    await until(async () => (await strings()) === 1001, 'once the typing stops, the new one is coloured, too');
    await until(async () => (await file('A.md')).startsWith('```csharp\nvar b = "new"; var a0 = "text"; // 0\n'), 'it is saved');
  });

  test('is copied with its button', async () => {
    await start({ 'A.md': '```js\nlet x;\n```\n' }, { tabs: ['A.md'] });
    await run('navigator.clipboard.writeText = async (text) => { window.copied = text; }');
    await click('.code-copy');
    assert.equal(await page.eval('window.copied'), 'let x;');
    assert.deepEqual(await texts('.code-copy'), ['Copied']);
  });
});

describe('pasted and dropped', () => {
  test('Markdown becomes what it stands for, unless it should stay as it is', async () => {
    await start();
    await write('Mine\n');
    await paste({ 'text/plain': '## Next\n\n- [ ] one\n- [ ] two\n\n**bold**' });
    await until(async () => (await file('Mine.md')) === 'Mine\n\n## Next\n\n- [ ] one\n- [ ] two\n\n**bold**\n', 'it is formatted');
    await type('\n');
    await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'V', code: 'KeyV', windowsVirtualKeyCode: 86, modifiers: CTRL | SHIFT });
    await paste({ 'text/plain': '# as it is' });
    await until(async () => (await file('Mine.md')).endsWith('**bold**\n\n\\# as it is\n'), 'the plain text');
  });

  test('a piece of a web page keeps its headings, lists, links and tables', async () => {
    await start();
    await write('Web\n');
    await paste({ 'text/plain': 'x', 'text/html': '<h2 style="color:red">Head</h2><p>Some <b>bold</b> <a href="https://example.com">link</a></p><ul><li>one</li><li>two</li></ul><table><tr><th>a</th></tr><tr><td>1</td></tr></table>' });
    await until(async () => (await file('Web.md')) === 'Web\n\n## Head\n\nSome **bold** [link](https://example.com)\n\n- one\n- two\n\n| a   |\n| --- |\n| 1   |\n', 'all of it');
  });

  test('pictures become files, and several come in their order', async () => {
    await start({ 'A.md': 'text\n\n```\ncode\n```\n' }, { tabs: ['A.md'] });
    await behind('text');
    await paste({}, `for (let i = 0; i < 2; i++) data.items.add(${picture})`);
    await until(async () => (await count('.writing img[src]')) === 2, 'both are shown');
    const [one, two] = await page.eval(`[...document.querySelectorAll('.writing img[src]')].map((i) => i.getAttribute('src'))`);
    assert.equal((await calls('notes.picture'))[0].type, 'image/png');
    await until(async () => (await file('A.md')) === `text![](${one})![](${two})\n\n\`\`\`\ncode\n\`\`\`\n`, 'both are in the file');
    await behind('code');
    await paste({}, `data.items.add(${picture})`);
    await until(async () => /```\ncode\n```\n\n!\[\]\(.*\)\n$/.test(await file('A.md')), 'one for code goes below it');
    assert.equal(await drop('.note:not([hidden]) .writing p', picture), true);
    await until(async () => (await page.eval(`document.querySelectorAll('.writing img[src]').length`)) === 4, 'and one that is dropped');
    quiet();
  });

  test('what is copied is Markdown for other programs, and just the words if it is one piece', async () => {
    await start({ 'A.md': '# Title\n\n- **one**\n- two\n' }, { tabs: ['A.md'] });
    const copied = () => page.eval(`const data = new DataTransfer(); document.querySelector('.writing').dispatchEvent(new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true })); return data.getData('text/plain')`);
    await press('a', CTRL);
    assert.equal(await copied(), '# Title\n\n- **one**\n- two');
    await select('Title');
    assert.equal(await copied(), 'Title');
  });

  test('text files become notes, whatever they were saved with', async () => {
    await start({ 'Käse.md': 'old\n' });
    const bytes = (name, ...all) => `new File([new Uint8Array(${JSON.stringify(all)})], ${JSON.stringify(name)})`;
    assert.equal(await drop('.cards', [bytes('Käse.md', 0x23, 0x20, 0xc3, 0xa4), bytes('Old.txt', 0x63, 0x61, 0x66, 0xe9), bytes('Wide.TXT', 0xff, 0xfe, 0xe4, 0, 0x62, 0), bytes('Mark.md', 0xef, 0xbb, 0xbf, 0x61)].join()), true);
    await until(async () => (await tabs()).length === 4, 'each has a tab');
    assert.deepEqual(await Promise.all(['Käse.md', 'Käse 2.md', 'Old.md', 'Wide.md', 'Mark.md'].map(file)), ['old\n', '# ä', 'café', 'äb', 'a']);
  });

  test('anything else is refused, and the window stays what it is', async () => {
    await start({ 'A.md': 'a\n' }, { tabs: ['A.md'] });
    assert.equal(await drop('.page', `new File(['x'], 'game.exe')`), true);
    await until(async () => (await message())?.startsWith('Only text files and pictures'), 'it says so');
    assert.deepEqual(await files(), ['A.md']);
  });
});

describe('the Markdown itself', () => {
  const source = () => page.eval(`document.querySelector('.note:not([hidden]) .source')?.value ?? null`);

  test('is shown, changed and saved, and one Undo takes all of it back', async () => {
    await start({ 'A.md': '# Hi\n\n* one\n' }, { tabs: ['A.md'] });
    await click('.tool', 'Markdown');
    assert.equal(await source(), '# Hi\n\n* one\n');
    assert.equal(await focus(), 'Markdown');
    await press('End', CTRL);
    await type('* two **bold**');
    await until(async () => (await file('A.md')) === '# Hi\n\n* one\n* two **bold**', 'it is saved the way it was typed');
    assert.equal(await page.eval(`document.querySelector('.tool[aria-label="Bold"]').disabled`), true);
    await click('.tool', 'Markdown');
    await becomes(() => texts('.writing li'), ['one', 'two bold']);
    await becomes(focus, 'the note');
    await wait(600);
    assert.equal(await file('A.md'), '# Hi\n\n* one\n* two **bold**');
    await press('z', CTRL);
    await until(async () => (await file('A.md')) === '# Hi\n\n- one\n', 'it is taken back');
  });

  test('follows a change from outside, and the cursor stays', async () => {
    await start({ 'A.md': 'one\ntwo\n' }, { tabs: ['A.md'] });
    await click('.tool', 'Markdown');
    await run(`document.querySelector('.source').setSelectionRange(7, 7)`);
    await outside('A.md', 'zero\none\ntwo\n');
    await until(async () => (await source()) === 'zero\none\ntwo\n', 'it shows');
    await type('!');
    await until(async () => (await file('A.md')) === 'zero\none\ntwo!\n', 'what is typed goes on in the same place');
  });
});

describe('finding words in a note', () => {
  const long = `# Fox\n\nThe **qu**ick fox\\\nand a quick dog\n\n| a | quick |\n| - | - |\n| b | c |\n\n\`\`\`js\nconst quick = ${'"a long line"; '.repeat(30)}quick();\n\`\`\`\n\n${Array.from({ length: 80 }, (_, i) => `Line ${i}\n\n`).join('')}The last quick one\n`;
  const bar = () => page.eval(`const f = document.querySelector('.note:not([hidden]) .find'); return f && [f.querySelector('input').value, f.querySelector('span').textContent]`);
  /** What is marked, and where the current one is on the screen. */
  const marked = () => page.eval(`
    const words = (name) => [...(CSS.highlights.get(name) ?? [])].map((r) => { const live = document.createRange(); live.setStart(r.startContainer, r.startOffset); live.setEnd(r.endContainer, r.endOffset); return live; });
    const [now] = words('find-now'), at = now?.getBoundingClientRect(), page = document.querySelector('.note:not([hidden]) .page').getBoundingClientRect();
    return { all: words('find').map(String), now: now ? String(now) : null, seen: !!at && at.top >= page.top && at.bottom <= page.bottom && at.left >= page.left && at.right <= page.right }`);

  test('Ctrl+F marks all of them and goes from one to the next', async () => {
    await start({ 'A.md': long }, { tabs: ['A.md'] });
    await press('f', CTRL);
    await until(async () => (await focus()) === 'Find in this note', 'the bar is there');
    await type('QUICK');
    await becomes(bar, ['QUICK', '1 of 6']);
    assert.deepEqual(await marked(), { all: ['quick', 'quick', 'quick', 'quick', 'quick'], now: 'quick', seen: true });
    const seen = [];
    for (const [key, keys] of [['Enter', 0], ['F3', 0], ['Enter', 0], ['Enter', 0], ['F3', 0], ['Enter', 0], ['Enter', SHIFT], ['F3', SHIFT]]) {
      await press(key, keys);
      seen.push((await bar())[1].split(' ')[0]);
      assert.equal((await marked()).seen, true, `find ${seen.at(-1)} can be seen`);
    }
    assert.deepEqual(seen, ['2', '3', '4', '5', '6', '1', '6', '5']);
    await click('.find button', 'Next');
    await click('.find button', 'Next');
    await becomes(bar, ['QUICK', '1 of 6']);
    assert.equal(await focus(), 'Find in this note');
    assert.equal(await file('A.md'), long, 'nothing in the note changes');
    assert.deepEqual(await calls('notes.write'), []);
    quiet();
  });

  test('Esc puts the cursor where the find is, and the marks go', async () => {
    await start({ 'A.md': 'one two\n\ntwo three\n' }, { tabs: ['A.md'] });
    await press('f', CTRL);
    await type('two');
    await press('Enter');
    await press('Escape');
    await becomes(bar, null);
    assert.deepEqual([await focus(), await selected(), (await marked()).all], ['the note', 'two', []]);
    await type('2');
    await until(async () => (await file('A.md')) === 'one two\n\n2 three\n', 'typing goes on there');
  });

  test('it starts at the cursor, with what is selected', async () => {
    await start({ 'A.md': 'one two\n\none three\n\none\n' }, { tabs: ['A.md'] });
    await select('three');
    await press('f', CTRL);
    await becomes(bar, ['three', '1 of 1']);
    await press('a', CTRL);
    await type('one');
    await becomes(bar, ['one', '3 of 3']);
    await press('Escape');
    await press('f', CTRL);
    await becomes(bar, ['one', '3 of 3']);
    await type('none');
    await becomes(bar, ['none', 'Nothing found']);
    await press('Enter');
    await press('Escape');
    assert.equal(await focus(), 'the note');
  });

  test('it keeps up while the note changes, and F3 works from the note', async () => {
    await start({ 'A.md': 'cat\n\n```js\nlet cat = 1;\n```\n' }, { tabs: ['A.md'] });
    await press('f', CTRL);
    await type('cat');
    await becomes(bar, ['cat', '1 of 2']);
    await behind('cat');
    await type(' and cats');
    await until(async () => (await bar())[1].endsWith('of 3'), 'a new one counts');
    assert.equal((await marked()).all.length, 2);
    await press('F3');
    assert.deepEqual([await selected(), await focus()], ['cat', 'the note']);
    await becomes(bar, ['cat', '3 of 3']);
    await until(async () => (await file('A.md')).includes('cat and cats'), 'it is saved');
    await outside('A.md', 'no more\n');
    await becomes(bar, ['cat', 'Nothing found']);
    await press('Escape');
    await becomes(bar, null);
  });

  test('it works in the Markdown itself', async () => {
    await start({ 'A.md': long }, { tabs: ['A.md'] });
    await click('.tool', 'Markdown');
    await press('f', CTRL);
    await type('quick');
    await becomes(bar, ['quick', '1 of 5']);
    assert.deepEqual(await marked(), { all: ['quick', 'quick', 'quick', 'quick'], now: 'quick', seen: true });
    await press('Enter', SHIFT);
    await becomes(bar, ['quick', '5 of 5']);
    assert.equal((await marked()).seen, true);
    await press('Escape');
    assert.deepEqual([await focus(), await selected()], ['Markdown', 'quick']);
    await press('F3');
    await becomes(bar, ['quick', '5 of 5']);
    await click('.tool', 'Markdown');
    await until(async () => (await bar())?.[1] === '5 of 6', 'it goes along when the note is shown the other way');
  });

  test('a note from the search of the library shows where the words are', async () => {
    await start({ 'A.md': `${'Line\n\n'.repeat(60)}Milk and bread\n\n\`\`\`\nmilk\n\`\`\`\n`, 'Milk bread.md': 'nothing of it\n' });
    await type('bread milk');
    await until(async () => (await count('.note-card mark')) > 2, 'both are found');
    await click('.note-card', 'A');
    await becomes(bar, ['bread milk', '1 of 3']);
    assert.deepEqual(await marked(), { all: ['bread', 'milk'], now: 'Milk', seen: true });
    await press('Enter');
    await becomes(bar, ['bread milk', '2 of 3']);
    await press('Escape');
    assert.deepEqual([await focus(), await selected()], ['the note', 'bread']);
    await press('k', CTRL);
    await until(async () => (await cards()).length === 2, 'the search is still there');
    await click('.note-card', 'Milk bread');
    await until(async () => (await front()) === 'Milk bread', 'it opens');
    await becomes(focus, 'the note');
    assert.equal(await bar(), null, 'words that are only in the name are not looked for');
  });

  test('every note has its own bar, and only the one in front is marked', async () => {
    await start({ 'A.md': 'one\n', 'B.md': 'one one\n' }, { tabs: ['A.md', 'B.md'] });
    await press('f', CTRL);
    await type('one');
    await becomes(bar, ['one', '1 of 1']);
    await press('Tab', CTRL);
    await becomes(bar, null);
    assert.deepEqual(await marked(), { all: [], now: null, seen: false });
    await press('f', CTRL);
    await type('one');
    await becomes(bar, ['one', '1 of 2']);
    await press('Tab', CTRL | SHIFT);
    await becomes(bar, ['one', '1 of 1']);
    assert.deepEqual(await marked(), { all: [], now: 'one', seen: true });
  });
});

describe('closing the window', () => {
  test('saves the last words and the name that is being typed', async () => {
    await start({ 'A.md': 'a\n' }, { tabs: ['A.md'] });
    await behind('a');
    await type(' last words');
    await click('.note-title');
    await press('a', CTRL);
    await type('Better');
    await run(`emitHost('leaving')`);
    await until(async () => (await calls('window.saved')).length === 1, 'it says that all is saved');
    assert.equal(await file('Better.md'), 'a last words\n');
    assert.deepEqual((await calls('notes.remember')).at(-1).page.tabs, ['Better.md']);
  });

  test('it stays if something can not be saved, until somebody says that it may go', async () => {
    await start({ 'A.md': 'a\n' }, { tabs: ['A.md'] });
    await run(`for (const method of ['notes.write', 'notes.create']) hostAnswers[method] = () => { throw new Error('There is not enough space on the disk.'); }; hostAnswers['window.close'] = () => emitHost('leaving')`);
    await behind('a');
    await type('b');
    await click('.window-button', 'Close');
    await until(async () => (await calls('window.stay')).length === 1, 'it stays');
    assert.equal(await message(), '“A” could not be saved: the drive is full.Close anyway');
    assert.deepEqual([await calls('window.saved'), await texts('.writing')], [[], ['ab']]);
    await click('.message button', 'Close anyway');
    await until(async () => (await calls('window.saved')).length === 1, 'it goes');
  });

  test('its buttons ask the program', async () => {
    await start();
    for (const [button, method] of [['Stay in front', 'window.pin'], ['Minimise', 'window.minimize'], ['Maximise', 'window.maximize'], ['Close', 'window.close']]) {
      await click('.window-button', button);
      assert.equal((await calls(method)).length, 1, method);
    }
    await run(`emitHost('window', { maximized: true, onTop: true })`);
    assert.equal(await count('.window-button[aria-label="Restore"]'), 1);
    assert.equal(await count('.window-button[aria-pressed="true"]'), 1);
  });
});

test('nothing is cut off in the smallest window', async () => {
  await page.size(520, 380);
  try {
    await start(some, { tabs: ['Shopping.md', 'Work/Plan.md', 'Films.md'] });
    await press('f', CTRL);
    await until(async () => (await focus()) === 'Find in this note', 'the bar is there');
    const outsiders = () => page.eval(`return [...document.querySelectorAll('button, input, select, .status span')].filter((e) => e.offsetParent && !e.closest('.tab-strip, .writing')).filter((e) => { const r = e.getBoundingClientRect(); return r.right > innerWidth || r.left < 0 || r.bottom > innerHeight; }).map((e) => e.getAttribute('aria-label') ?? e.textContent)`);
    assert.deepEqual(await outsiders(), []);
    await click('.home');
    assert.deepEqual(await outsiders(), []);
  } finally { await page.size(1000, 680); }
});

test('Style Studio sets the keys that open the notes', async () => {
  await page.go(`${address}studio.html?plain`);
  await page.eval('while (!document.querySelector(".group")) await new Promise((r) => setTimeout(r, 20)); return 1');
  await click('button', 'Dock');
  const row = `[...document.querySelectorAll('.control')].find((c) => c.querySelector('label')?.firstChild.textContent === 'Notes')`;
  await until(() => page.eval(`!!${row}`), 'there is a field for them');
  assert.match(await page.eval(`${row}.textContent`), /Opens your notes from anywhere/);
  await run(`emitHost('state', { hotkeysTaken: ['notes'] })`);
  await until(() => page.eval(`${row}.textContent.includes('Another program already uses these keys')`), 'it says that they are taken');
  await run(`${row}.querySelector('.button').focus(); ${row}.querySelector('.button').click()`);
  await press('j', CTRL | ALT);
  await until(() => page.eval(`hostConfig.notesHotkey === 'Ctrl+Alt+J'`), 'they are saved');
});
