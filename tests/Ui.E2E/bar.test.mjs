// The bar: hovering, clicking, putting icons in order, taking them off, dropping files in.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wait } from './page.mjs';
import { HEIGHT, WIDTH, address, app, folder, useDock } from './setup.mjs';

const dock = useDock();
const { areas, calls, centre, clickText, drag, emit, items, label, order, pickUp, setUp, shows, still, staysInside, text } = dock;

test('hovering shows the name, and the window grows only while it does', async () => {
  const beta = await centre('beta');
  const atRest = (await areas()).rects;
  assert.equal(atRest.length, 1);
  await dock.page.move(beta.x, beta.y);
  await still();
  assert.equal(await label(), 'Beta');
  assert.ok((await centre('beta')).width > 60);
  assert.equal((await areas()).rects.length, 2);
  await dock.page.leave();
  await still();
  assert.equal(await label(), null);
  assert.deepEqual((await areas()).rects, atRest);
});

test('a click opens an app, and only one click', async () => {
  const { x, y } = await centre('gamma');
  await dock.page.click(x, y);
  await wait(50);
  assert.deepEqual(await calls('item.open'), [{ id: 'gamma', admin: false }]);
});

test('icons can be put in another order, and nothing else is saved', async () => {
  const e = await centre('epsilon');
  await drag('alpha', e.x + 22, e.y);
  assert.equal(await order(), 'Beta Gamma Tools(Hammer Saw Drill) Delta Epsilon Alpha');
  const saved = await calls('config.save');
  assert.equal(saved.length, 1);
  assert.deepEqual(Object.keys(saved[0].patch), ['items']);
  assert.equal((await calls('item.open')).length, 0);
});

test('a folder can be moved past icons without swallowing them', async () => {
  const a = await centre('alpha');
  await drag('tools', a.x - 24, a.y);
  assert.equal(await order(), 'Tools(Hammer Saw Drill) Alpha Beta Gamma Delta Epsilon');
});

test('passing over an app quickly does not make a folder', async () => {
  const b = await centre('beta');
  await drag('delta', b.x, b.y, 0);
  assert.ok(!(await order()).includes('New folder'));
  assert.equal((await items()).length, 6);
});

test('dragging an icon away removes it, and Undo brings it back', async () => {
  const b = await centre('beta');
  await pickUp('beta');
  await dock.page.move(b.x, b.y - 300, 12);
  await wait(80);
  assert.equal(await label(), 'Remove');
  assert.deepEqual((await areas()).rects.at(-1), [0, 0, WIDTH, HEIGHT]);
  await dock.page.up();
  await still();
  assert.equal(await order(), 'Alpha Gamma Tools(Hammer Saw Drill) Delta Epsilon');
  assert.ok((await text('.toast')).includes('Removed Beta'));
  await clickText('.toast button', 'Undo');
  assert.equal(await order(), 'Alpha Beta Gamma Tools(Hammer Saw Drill) Delta Epsilon');
});

test('Esc in the middle of a drag puts everything back', async () => {
  const b = await centre('beta');
  await pickUp('beta');
  await dock.page.move(b.x + 200, b.y - 250, 8);
  await emit('dismiss', 'key');
  await wait(50);
  await dock.page.up();
  await still();
  assert.equal(await order(), 'Alpha Beta Gamma Tools(Hammer Saw Drill) Delta Epsilon');
  assert.equal((await calls('config.save')).length, 0);
  assert.equal((await calls('item.open')).length, 0);
  assert.equal((await areas()).rects.length, 1);
});

test('files dropped from other programs land in the gap, or in a folder', async () => {
  const beta = await centre('beta');
  const from = (phase, x, y) => dock.page.eval(`emitHost('drag', { phase: '${phase}', x: ${x}, y: ${y} }); return 1`);
  const drop = (name) => dock.page.eval(`emitHost('drop', { x: 0, y: 0, items: [${JSON.stringify(app(name))}] }); return 1`);

  await from('enter', beta.x - 25, beta.y);
  await still();
  const alpha = await centre('alpha'), moved = await centre('beta');
  assert.ok(moved.x - alpha.x > 100, 'there is a gap between Alpha and Beta');
  await from('drop', beta.x - 25, beta.y);
  await drop('Notes');
  await still();
  assert.equal(await order(), 'Alpha Notes Beta Gamma Tools(Hammer Saw Drill) Delta Epsilon');

  const tools = await centre('tools');
  await from('enter', tools.x, tools.y);
  await wait(50);
  await from('drop', tools.x, tools.y);
  await drop('Nails');
  await still();
  assert.equal(await order(), 'Alpha Notes Beta Gamma Tools(Hammer Saw Drill Nails) Delta Epsilon');

  await from('enter', beta.x, beta.y);
  await from('leave', 0, 0);
  await still();
  assert.equal((await items()).length, 7);
});

test('the wave keeps the icon under the mouse there and lets none overlap', async () => {
  await setUp({ hover: 'wave', hoverScale: 1.8 });
  const { x, y } = await centre('gamma');
  await dock.page.move(x, y);
  await still();
  const boxes = await dock.page.eval(`[...document.querySelectorAll('.tile .plate')].map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.right, r.bottom]).sort((a, b) => a[0] - b[0])`);
  assert.ok(Math.abs((await centre('gamma')).x - x) < 1);
  assert.ok((await centre('gamma')).width > 90);
  for (let i = 1; i < boxes.length; i++) assert.ok(boxes[i][0] >= boxes[i - 1][1], `icon ${i} overlaps`);
  assert.ok(boxes.every((b) => Math.abs(b[2] - boxes[0][2]) < 1), 'all stand on the same line');
});

test('what the dock says at its first start is not hidden behind other windows', async () => {
  await dock.page.go(`${address}?plain&notice=Welcome`);
  await dock.page.eval('while (!document.querySelector(".toast")) await new Promise((r) => setTimeout(r, 20)); return 1');
  await still();
  assert.match(await text('.toast'), /^Welcome/);
  assert.deepEqual((await calls('dock.raise')).at(-1), { on: true });
  await staysInside('welcome');
  await emit('dismiss', 'click');
  await still();
  assert.equal(await shows('.toast'), false);
  assert.deepEqual((await calls('dock.raise')).at(-1), { on: false });
});

test('nothing went wrong behind the scenes', () => assert.deepEqual(dock.page.problems, []));
