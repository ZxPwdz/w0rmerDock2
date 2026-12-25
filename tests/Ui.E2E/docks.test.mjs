// A dock that hides until it is needed, widgets, and several docks to switch between.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wait } from './page.mjs';
import { app, useDock } from './setup.mjs';

const dock = useDock();
const { areas, calls, centre, click, clickText, drag, emit, items, label, menu, order, setUp, shows, still, staysInside, text } = dock;
const patches = async () => (await calls('config.save')).map(({ patch }) => patch);
const typeName = async (name) => { await dock.page.type(name); await dock.page.key('Enter', 'Enter', 13); await still(); };

// ---- out of the way -----------------------------------------------------------------------------------------------------

const isAway = async () => (await calls('dock.away')).at(-1)?.on ?? false;
const until = async (away) => {
  for (const end = Date.now() + 5000; Date.now() < end && (await isAway()) !== away;) await wait(20);
  assert.equal(await isAway(), away);
  await still();
};
const hiding = async (more) => { await setUp({ autoHide: true, ...more }); await until(true); };
const line = async () => { const [x, y, width, height] = (await areas()).bar; return { x: x + width / 2, y: y + height / 2, width, height }; };

for (const edge of ['bottom', 'top']) {
  test(`at the ${edge} the dock slides out of sight, and leaves a thin line that calls it back`, async () => {
    await hiding({ edge, theme: 'cursex-crimson' });
    const { x, y, height } = await line(), { rects } = await areas();
    assert.equal(rects.length, 1);
    assert.ok(height <= 12 && (edge === 'bottom' ? rects[0][1] + rects[0][3] === 680 : rects[0][1] === 0), JSON.stringify(rects));
    assert.equal(await dock.page.eval(`getComputedStyle(document.querySelector('.bar-layer')).visibility`), 'hidden');
    await staysInside('hidden');

    await dock.page.move(x, y);
    await until(false);
    assert.ok((await areas()).bar[3] > 40);
    await staysInside('called back');
    await click('beta');
    assert.deepEqual(await calls('item.open'), [{ id: 'beta', admin: false }]);
    await dock.page.leave();
    await until(true);
  });
}

test('nothing is drawn while it is out of sight', async () => {
  await dock.page.eval(`
    window.drawn = 0;
    for (const name of ['drawArrays', 'drawElements']) { const real = WebGL2RenderingContext.prototype[name]; WebGL2RenderingContext.prototype[name] = function (...a) { drawn++; return real.apply(this, a); }; }
    return 1`);
  const drawnIn = async (ms) => { const before = await dock.page.eval('drawn'); await wait(ms); return (await dock.page.eval('drawn')) - before; };
  await setUp({ theme: 'cursex-crimson', autoHide: true });
  assert.ok((await drawnIn(500)) > 3, 'it moves while it can be seen');
  await until(true);
  assert.equal(await drawnIn(600), 0);
});

test('a mouse that only crosses the line does not call it', async () => {
  await hiding();
  const { x, y } = await line();
  await dock.page.move(x, y);
  await wait(40);
  await dock.page.leave();
  await wait(400);
  assert.ok(await isAway());
});

test('it stays while something is open, and a file dragged onto the line calls it', async () => {
  await hiding();
  const { x, y } = await line();
  await emit('drag', { phase: 'enter', x, y });
  await until(false);
  await emit('drag', { phase: 'leave', x: 0, y: 0 });
  await until(true);

  await emit('command', 'search');
  await until(false);
  await wait(1000);
  assert.ok(!(await isAway()));
  await dock.page.key('Escape', 'Escape', 27);
  await until(true);
});

test('hiding is one of the places in the menu, and says how to call the dock back', async () => {
  await menu('Position');
  await clickText('.menu button', 'Hidden until needed');
  assert.deepEqual(await patches(), [{ autoHide: true }]);
  assert.match(await text('.toast'), /Rest the mouse on the line/);
  await menu('Position');
  await clickText('.menu button', 'Always on top');
  assert.deepEqual((await patches()).slice(1), [{ layer: 'top' }, { autoHide: false }]);
});

// ---- widgets ------------------------------------------------------------------------------------------------------------

const widget = (kind, name) => ({ id: kind, kind: 'widget', name, widget: kind });
const gauges = [widget('cpu', 'Processor'), widget('gpu', 'Graphics'), widget('memory', 'Memory')];

test('widgets are added and removed in the menu, which stays open for the next one', async () => {
  await menu('Add');
  await clickText('.menu button', 'Widget');
  for (const name of ['Clock', 'Graphics', 'Memory', 'Graphics']) await clickText('.menu button', name);
  assert.deepEqual((await items()).slice(6).map((i) => [i.kind, i.widget]), [['widget', 'clock'], ['widget', 'memory']]);
  assert.ok(await shows('.menu'));
});

test('the gauges show what the program reports, and their names say more', async () => {
  await setUp({ items: [...gauges, app('Alpha')] });
  await emit('system', { cpu: 12, gpu: null, memory: 91, memoryUsed: 14.6 * 1024 ** 3, memoryTotal: 16 * 1024 ** 3, driveFree: 2 ** 38 });
  await still();
  const shown = (id) => dock.page.eval(`document.querySelector('.tile[data-id="${id}"] .value').textContent`);
  assert.deepEqual([await shown('cpu'), await shown('gpu'), await shown('memory')], ['12', '\u2013', '91']);
  assert.equal(await dock.page.eval(`[...document.querySelectorAll('.tile [data-busy]')].map((e) => e.closest('.tile').dataset.id).join()`), 'memory');
  const { x, y } = await centre('memory');
  await dock.page.move(x, y);
  await still();
  assert.equal(await label(), 'Memory 91 %, 14.6 GB of 16.0 GB');
  await click('cpu');
  assert.deepEqual(await calls('app.taskManager'), [null]);
});

test('the clock tells the time, with digits or with hands', async () => {
  await setUp({ items: [app('Alpha'), widget('clock', 'Clock')] });
  const now = await dock.page.eval(`const d = new Date(); return [d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, '0')).join('')`);
  assert.equal(await text('.tile .widget'), now);
  await emit('state', { hours24: false });
  await still();
  assert.equal(await text('.tile .hours'), String(+now.slice(0, 2) % 12 || 12));
  await emit('state', { hours24: true });
  await click('clock');
  assert.equal((await items())[1].face, 'hands');
  assert.equal(await dock.page.eval(`document.querySelectorAll('.tile .hand').length`), 2);
  assert.deepEqual(await calls('item.open'), []);
});

test('a widget can be moved, but makes no folder and goes into none', async () => {
  await setUp({ items: [app('Alpha'), app('Beta'), widget('clock', 'Clock')] });
  const { x, y } = await centre('alpha');
  await drag('clock', x + 3, y, 450);
  assert.deepEqual((await items()).map((i) => i.kind).sort(), ['app', 'app', 'widget']);
  assert.notEqual((await items())[2].id, 'clock');
  await click('clock', 'right');
  await clickText('.menu button', 'Remove');
  assert.equal((await items()).length, 2);
});

// ---- several docks ------------------------------------------------------------------------------------------------------

const accent = () => dock.page.eval(`getComputedStyle(document.querySelector('.dock')).getPropertyValue('--accent')`);
const docks = {
  docks: [{ id: 'main', name: 'Main' }, { id: 'games', name: 'Games', theme: 'titanium', items: [app('Chess'), app('Go')] }, { id: 'work', name: 'Work', items: [app('Mail')] }], dock: 'main',
};

test('a new dock starts empty, asks for a name, and the old one is still there', async () => {
  const before = await order();
  await menu('Docks');
  await clickText('.menu button', 'New dock');
  assert.equal(await order(), '');
  assert.match(await text('.empty'), /Drop apps/);
  assert.match(await text('.popover'), /Name of this dock/);
  await staysInside('new dock');
  await typeName('Games');
  assert.deepEqual((await dock.page.eval('hostConfig.docks')).map((d) => d.name), ['Main', 'Games']);
  await menu('Docks');
  await clickText('.menu button', 'Main');
  assert.equal(await order(), before);
  assert.match(await text('.toast'), /^Main/);
});

test('each dock has its own icons and look, one turn of the wheel with Shift apart', async () => {
  await setUp(docks);
  const { x, y } = await centre('beta');
  const wheel = async (deltaY) => { await dock.page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY, modifiers: 8 }); await still(); };
  await wheel(120);
  assert.deepEqual([await order(), await accent()], ['Chess Go', '#ffab12']);
  await wheel(120);
  assert.deepEqual([await order(), await accent()], ['Mail', '#ffab12']);
  await wheel(120);
  assert.deepEqual([await order(), await accent()], ['Alpha Beta Gamma Tools(Hammer Saw Drill) Delta Epsilon', '#ff0000']);
  await wheel(-120);
  assert.equal(await order(), 'Mail');
  await emit('useDock', 'games'); // from the tray
  await still();
  assert.equal(await order(), 'Chess Go');
});

test('the search finds what is on the other docks, and opens it from there', async () => {
  await setUp(docks);
  await emit('command', 'search');
  await still();
  await dock.page.type('ch');
  await still();
  assert.match(await text('.search li[aria-selected="true"]'), /^ChessGames/);
  await dock.page.key('Enter', 'Enter', 13);
  await still();
  assert.deepEqual(await calls('item.open'), [{ id: 'chess', admin: false }]);
});

test('a dock can be copied, renamed and deleted, and a deleted one comes back with Undo', async () => {
  await setUp(docks);
  await menu('Docks');
  await clickText('.menu button', 'Copy this dock');
  await typeName('Second');
  assert.equal(await order(), 'Alpha Beta Gamma Tools(Hammer Saw Drill) Delta Epsilon');
  assert.ok((await items()).every((i) => i.id !== 'alpha'));
  await menu('Docks');
  await clickText('.menu button', 'Delete this dock');
  assert.deepEqual((await dock.page.eval('hostConfig.docks')).map((d) => d.name), ['Main', 'Games', 'Work']);
  assert.match(await text('.toast'), /Deleted Second/);
  await clickText('.toast button', 'Undo');
  assert.deepEqual((await dock.page.eval('hostConfig.docks')).map((d) => d.name), ['Main', 'Second', 'Games', 'Work']);
  assert.equal(await order(), 'Alpha Beta Gamma Tools(Hammer Saw Drill) Delta Epsilon');
});

test('nothing went wrong behind the scenes', () => assert.deepEqual(dock.page.problems, []));
