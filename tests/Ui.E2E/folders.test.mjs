// Folders: making, filling, opening, emptying. And the right-click menus with everything they open.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wait } from './page.mjs';
import { app, folder, useDock } from './setup.mjs';

const dock = useDock();
const { answer, areas, calls, centre, clickText, drag, emit, items, label, order, pickUp, setUp, shows, still, text } = dock;

test('holding one app over another makes a folder, ready to be named', async () => {
  const b = await centre('beta');
  await pickUp('delta');
  await dock.page.move(b.x, b.y, 12);
  await wait(400);
  assert.equal(await label(), 'New folder');
  await dock.page.up();
  await still();
  assert.equal(await order(), 'Alpha New folder(Beta Delta) Gamma Tools(Hammer Saw Drill) Epsilon');
  assert.ok(await dock.page.eval(`document.activeElement.classList.contains('name-field')`));
  assert.deepEqual((await calls('dock.keyboard')).at(-1), { on: true });
  await dock.page.type('Work');
  await dock.page.key('Enter', 'Enter', 13);
  await still();
  assert.equal(await order(), 'Alpha Work(Beta Delta) Gamma Tools(Hammer Saw Drill) Epsilon');
  assert.deepEqual((await calls('dock.keyboard')).at(-1), { on: false });
});

test('dropping on a folder adds to it', async () => {
  const t = await centre('tools');
  await drag('alpha', t.x, t.y);
  assert.equal(await order(), 'Beta Gamma Tools(Hammer Saw Drill Alpha) Delta Epsilon');
});

test('a folder opens, runs its apps and closes again', async () => {
  const { x, y } = await centre('tools');
  await dock.page.click(x, y);
  await still();
  assert.equal(await text('.panel-name'), 'Tools');
  assert.deepEqual((await calls('dock.raise')).at(-1), { on: true });
  const saw = await centre('saw');
  await dock.page.click(saw.x, saw.y);
  await still();
  assert.deepEqual(await calls('item.open'), [{ id: 'saw', admin: false }]);
  assert.equal(await shows('.panel'), false);
  assert.deepEqual((await calls('dock.raise')).at(-1), { on: false });
  assert.equal((await areas()).rects.length <= 2, true);
});

test('a click elsewhere or Esc closes the folder', async () => {
  const { x, y } = await centre('tools');
  for (const how of ['click', 'key']) {
    await dock.page.click(x, y);
    await still();
    assert.ok(await shows('.panel'));
    await emit('dismiss', how);
    await still();
    assert.equal(await shows('.panel'), false, how);
  }
});

test('apps can be put in another order inside a folder', async () => {
  const { x, y } = await centre('tools');
  await dock.page.click(x, y);
  await still();
  const drill = await centre('drill');
  await drag('hammer', drill.x, drill.y);
  assert.equal(await order(), 'Alpha Beta Gamma Tools(Saw Drill Hammer) Delta Epsilon');
  assert.ok(await shows('.panel'));
});

test('an app can be dragged out of a folder onto the bar, and into the open folder', async () => {
  const { x, y } = await centre('tools');
  await dock.page.click(x, y);
  await still();
  const a = await centre('alpha');
  await drag('saw', a.x - 60, a.y);
  assert.equal(await order(), 'Saw Alpha Beta Gamma Tools(Hammer Drill) Delta Epsilon');
  let drill = await centre('drill');
  await pickUp('beta');
  await dock.page.move(drill.x, drill.y, 12);
  await still(); // the panel makes room; now aim at where Drill has ended up
  drill = await centre('drill');
  await dock.page.move(drill.x, drill.y, 6);
  await still();
  await dock.page.up();
  await still();
  assert.equal(await order(), 'Saw Alpha Gamma Tools(Hammer Beta Drill) Delta Epsilon');
});

test('waiting over a folder opens it, so an app can be placed inside', async () => {
  const t = await centre('tools');
  await pickUp('epsilon');
  await dock.page.move(t.x, t.y, 12);
  await wait(900);
  assert.ok(await shows('.panel'));
  const h = await centre('hammer');
  await dock.page.move(h.x, h.y, 10);
  await wait(100);
  await dock.page.up();
  await still();
  assert.equal(await order(), 'Alpha Beta Gamma Tools(Epsilon Hammer Saw Drill) Delta');
});

test('taking the last app out removes the folder', async () => {
  await setUp({ items: [app('Alpha'), folder('Tools', 'Saw'), app('Beta')] });
  const { x, y } = await centre('tools');
  await dock.page.click(x, y);
  await still();
  const a = await centre('alpha');
  await drag('saw', a.x - 60, a.y);
  assert.equal(await order(), 'Saw Alpha Beta');
  assert.equal(await shows('.panel'), false);
});

test('at the top of the screen everything opens downwards', async () => {
  await setUp({ edge: 'top' });
  const { x, y } = await centre('tools');
  assert.ok(y < 140);
  await dock.page.click(x, y);
  await still();
  const panel = await dock.page.eval(`document.querySelector('.panel').getBoundingClientRect().top`);
  assert.ok(panel > y + 40);
  await dock.page.click(x, y, 'right');
  await still();
  assert.ok(await dock.page.eval(`document.querySelector('.menu').getBoundingClientRect().top`) > y);
});

test('the menu renames, sets a hotkey and removes', async () => {
  const { x, y } = await centre('gamma');
  await dock.page.click(x, y, 'right');
  await still();
  await clickText('.menu button', 'Rename');
  await dock.page.type('Third');
  await dock.page.key('Enter', 'Enter', 13);
  await still();
  assert.equal((await items())[2].name, 'Third');

  await dock.page.click(x, y, 'right');
  await still();
  await clickText('.menu button', 'Hotkey');
  await dock.page.key('k', 'KeyK', 75);
  await wait(50);
  assert.ok((await text('.popover')).includes('Add Ctrl'));
  await dock.page.key('k', 'KeyK', 75, 1 | 2); // Alt and Ctrl
  await wait(100);
  assert.equal((await items())[2].hotkey, 'Ctrl+Alt+K');
  assert.deepEqual((await calls('hotkeys.pause')).map((c) => c.on), [true, false]);
  await clickText('.popover button', 'Done');

  await dock.page.click(x, y, 'right');
  await still();
  assert.ok((await text('.menu')).includes('Ctrl+Alt+K'));
  await clickText('.menu button', 'Remove');
  assert.equal(await order(), 'Alpha Beta Tools(Hammer Saw Drill) Delta Epsilon');
});

test('looks can be tried on from the menu', async () => {
  const { bar } = await areas();
  await dock.page.click(bar[0] + 14, bar[1] + 50, 'right');
  await still();
  await clickText('.menu button', 'Looks');
  const accent = () => dock.page.eval(`getComputedStyle(document.querySelector('.dock')).getPropertyValue('--accent')`);
  const at = await dock.page.eval(`const e = [...document.querySelectorAll('.menu-list button')].find((b) => b.textContent === 'Classic Blue'); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + 60, y: r.y + 10 }`);
  await dock.page.move(at.x, at.y);
  await still();
  assert.equal(await accent(), '#00d2ff');
  assert.equal((await calls('config.save')).length, 0);
  await dock.page.move(bar[0] + 300, bar[1] + 50);
  await still();
  assert.equal(await accent(), '#ff0000');
  await clickText('.menu-list button', 'Classic Blue');
  assert.equal(await accent(), '#00d2ff');
  assert.deepEqual(await calls('config.save'), [{ patch: { theme: 'classic-blue' } }]);
});

test('a program that is gone can be found again', async () => {
  await emit('state', { missing: ['beta'] });
  await answer('item.open', "Beta can't be found any more.");
  await answer('pick.apps', [{ id: 'new', kind: 'app', name: 'beta2', target: 'D:\\Beta2.exe', icon: 'b.png' }]);
  const { x, y } = await centre('beta');
  await dock.page.click(x, y);
  await still();
  assert.ok((await text('.toast')).includes("can't be found"));
  await clickText('.toast button', 'Fix');
  const beta = (await items())[1];
  assert.deepEqual([beta.id, beta.name, beta.target], ['beta', 'Beta', 'D:\\Beta2.exe']);
});

test('nothing went wrong behind the scenes', () => assert.deepEqual(dock.page.problems, []));
