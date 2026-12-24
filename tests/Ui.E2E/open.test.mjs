// Getting to things: apps that are open already, the search, and folders that show a real one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { app, useDock } from './setup.mjs';

const dock = useDock();
const { answer, areas, calls, click, clickText, drag, centre, emit, items, order, setUp, shows, still, staysInside, text } = dock;

const ids = (selector) => dock.page.eval(`[...document.querySelectorAll('${selector}')].map((e) => e.dataset.id).sort().join(' ')`);
const list = (selector) => dock.page.eval(`[...document.querySelectorAll('${selector}')].map((e) => e.textContent)`);
const menuOf = async (id) => { await click(id, 'right'); return list('.menu button'); };
const SHIFT = 8, CTRL = 2;

// ---- apps that are open -------------------------------------------------------------------------------------------------

test('an app that is open has a dot, and so has the folder it is in', async () => {
  assert.equal(await ids('[data-running]'), '');
  await emit('state', { running: ['alpha', 'saw'] });
  await still();
  assert.equal(await ids('.tile[data-running]'), 'alpha tools');
  await staysInside('dots');
  await click('tools');
  assert.equal(await ids('.cell[data-running]'), 'saw');
  await emit('state', { running: [] });
  await still();
  assert.equal(await ids('[data-running]'), '');
});

test('a click opens an app or brings it to the front; Shift or the middle button opens it once more', async () => {
  await emit('state', { running: ['alpha'] });
  await click('alpha');
  await click('alpha', 'left', SHIFT);
  await click('alpha', 'middle');
  assert.deepEqual(await calls('item.open'), [{ id: 'alpha', admin: false }, { id: 'alpha', admin: false, another: true }, { id: 'alpha', admin: false, another: true }]);
});

test('the menu of an app that is open offers both', async () => {
  assert.equal((await menuOf('alpha'))[0], 'Open');
  await emit('dismiss', 'click');
  await emit('state', { running: ['alpha'] });
  await still();
  assert.deepEqual((await menuOf('alpha')).slice(0, 2), ['Bring to the front', 'Open anotherShift + click']);
  await clickText('.menu button', 'Open another');
  assert.deepEqual(await calls('item.open'), [{ id: 'alpha', admin: false, another: true }]);
});

// ---- the search ---------------------------------------------------------------------------------------------------------

const enter = (modifiers) => dock.page.key('Enter', 'Enter', 13, modifiers).then(still);
const search = async (typed) => { await emit('command', 'search'); await still(); await dock.page.type(typed); await still(); };
const hits = () => dock.page.eval(`[...document.querySelectorAll('.search li')].map((e) => [e.querySelector('b').textContent, e.querySelector('small').textContent, e.ariaSelected === 'true' ? '*' : ''].join('|'))`);

test('two letters and Enter open an app', async () => {
  await search('be');
  assert.deepEqual((await calls('dock.keyboard')).at(-1), { on: true });
  assert.deepEqual((await calls('dock.raise')).at(-1), { on: true });
  assert.deepEqual(await hits(), ['Beta|On the dock|*']);
  await staysInside('search');
  await enter();
  assert.deepEqual(await calls('item.open'), [{ id: 'beta', admin: false }]);
  assert.equal(await shows('.search'), false);
  assert.deepEqual((await calls('dock.keyboard')).at(-1), { on: false });
});

test('it finds apps in folders and in the Start menu, those from the Store included', async () => {
  await search('p');
  assert.deepEqual(await hits(), ['Paint|Start menu|*', 'Paint 3D|Start menu|', 'Media Player|Start menu|', 'Alpha|On the dock|', 'Epsilon|On the dock|', 'WordPad|Start menu|', 'Character Map|Start menu|']);
  await dock.page.eval(`document.querySelector('.search input').select(); return 1`);
  await dock.page.type('sa');
  await still();
  assert.deepEqual(await hits(), ['Saw|On the dock, Tools|*']);
  await enter(CTRL);
  assert.deepEqual(await calls('item.open'), [{ id: 'saw', admin: true }]);
});

test('the arrow keys choose, and the best one lies next to the field', async () => {
  const inOrder = () => dock.page.eval(`const y = (s) => document.querySelector(s).getBoundingClientRect().y; return y('.search li:first-child') < y('.search .field') ? 'above' : 'below'`);
  await search('pa');
  assert.equal(await inOrder(), 'above');
  await dock.page.key('ArrowUp', 'ArrowUp', 38);
  await dock.page.key('ArrowUp', 'ArrowUp', 38);
  await dock.page.key('ArrowDown', 'ArrowDown', 40);
  await enter();
  assert.deepEqual(await calls('apps.open'), [{ name: 'Paint 3D', target: 'C:\\Start\\Paint 3D.lnk', admin: false }]);
  await setUp({ edge: 'top' });
  await search('pa');
  assert.equal(await inOrder(), 'below');
  await staysInside('search at the top');
});

test('an app from the Start menu can be added to the dock', async () => {
  await search('calc');
  await clickText('.search .button', 'Add to the dock');
  assert.equal((await items()).at(-1).name, 'Calculator');
  assert.deepEqual(await calls('apps.open'), []);
  assert.equal(await shows('.search'), false);
});

test('the hotkey opens and closes the search, and so do the menu and Esc', async () => {
  await emit('command', 'search');
  await still();
  assert.ok(await shows('.search'));
  await emit('command', 'search');
  await still();
  assert.equal(await shows('.search'), false);
  await dock.menu('Search');
  assert.ok(await dock.page.eval(`document.activeElement.matches('.search .field')`));
  await dock.page.type('nothing like this');
  await still();
  assert.match(await text('.search'), /Nothing by that name/);
  await dock.page.key('Escape', 'Escape', 27);
  await still();
  assert.equal(await shows('.search'), false);
});

// ---- Windows folders ----------------------------------------------------------------------------------------------------

const withDownloads = async () => {
  await answer('live.list', { files: ['Holiday.jpg', 'Invoice.pdf', 'Pictures', 'Setup.exe'].map((name) => ({ name, folder: name === 'Pictures', changed: '2026-01-05T12:00:00Z' })), more: 0 });
  await setUp({ items: [app('Alpha'), { ...app('Downloads'), target: 'C:\\Downloads', live: true }, app('Beta')] });
};
const files = () => list('.cell > span');

test('a Windows folder shows what is in it, as it is at the moment', async () => {
  await withDownloads();
  await click('downloads');
  assert.equal(await text('.panel-name'), 'Downloads');
  assert.deepEqual((await files()).sort(), ['Holiday.jpg', 'Invoice.pdf', 'Pictures', 'Setup.exe']);
  await dock.page.eval(`await Promise.all([...document.querySelectorAll('.cell img')].map((i) => i.decode())); return 1`); // or it throws
  await staysInside('Windows folder');

  await answer('live.list', { files: [{ name: 'New.zip', folder: false, changed: '2026-02-01T12:00:00Z' }], more: 12 });
  await emit('live', null);
  await still();
  assert.deepEqual((await files()).sort(), ['New.zip', 'Show all']);
  assert.match(await text('.panel'), /\+12/);
  await emit('dismiss', 'click');
  await still();
  assert.deepEqual(await calls('live.close'), [null]);
  assert.deepEqual(await calls('item.open'), []);
});

test('its files open with a click, have a menu, and stay where they are', async () => {
  await withDownloads();
  await click('downloads');
  const { x, y } = await centre('file Invoice.pdf');
  await dock.page.move(x, y);
  await dock.page.down();
  await dock.page.move(x + 60, y - 40, 6);
  assert.equal(await shows('[data-held]'), false);
  await dock.page.up();
  await still();
  assert.deepEqual(await calls('live.open'), []);

  assert.deepEqual(await menuOf('file Invoice.pdf'), ['Open', 'Show in Explorer', 'Add to the dock']);
  await clickText('.menu button', 'Add to the dock');
  assert.equal((await items()).at(-1).name, 'Invoice.pdf');
  await click('file Setup.exe');
  assert.deepEqual(await calls('live.open'), [{ name: 'Setup.exe' }]);
  assert.equal(await shows('.panel'), false);
});

test('an icon dropped on a Windows folder lands beside it', async () => {
  await withDownloads();
  const { x, y } = await centre('downloads');
  await drag('beta', x + 4, y, 400);
  assert.deepEqual((await items()).map((i) => i.kind), ['app', 'app', 'app']);
  assert.equal((await items()).length, 3);
});

test('a folder that can not be read says so, and any folder can be one or the other', async () => {
  await withDownloads();
  await answer('live.list', null);
  await click('downloads');
  assert.match(await text('.toast'), /Downloads can't be read right now/);
  assert.equal(await shows('.panel'), false);
  await emit('state', { folders: ['downloads'] });
  await still();
  assert.ok((await menuOf('downloads')).includes('Show contents on the dock'));
  await clickText('.menu button', 'Show contents on the dock');
  await click('downloads');
  assert.deepEqual(await calls('item.open'), [{ id: 'downloads', admin: false }], 'opens in Explorer now');
  assert.ok(!('live' in (await items())[1]) || !(await items())[1].live);
});

test('nothing went wrong behind the scenes', async () => {
  assert.deepEqual(dock.page.problems, []);
  assert.equal(await order(), 'Alpha Beta Gamma Tools(Hammer Saw Drill) Delta Epsilon');
  assert.ok((await areas()).rects.length <= 2);
});
