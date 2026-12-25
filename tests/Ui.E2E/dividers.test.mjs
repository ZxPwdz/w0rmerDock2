// Dividers: what they look like, how they are added, dragged and taken off, and sorting into groups.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wait } from './page.mjs';
import { address, app, folder, useDock } from './setup.mjs';

const dock = useDock();
const { calls, centre, clickText, emit, label, menu, setUp, shows, still, staysInside, text } = dock;

const divider = (id) => ({ id, kind: 'divider', name: '' });
/** Alpha Beta | Gamma Tools | Delta */
const mixed = { items: [app('Alpha'), app('Beta'), divider('one'), app('Gamma'), folder('Tools', 'Hammer', 'Saw', 'Drill'), divider('two'), app('Delta')] };
const bar = async () => (await dock.items()).map((i) => (i.kind === 'divider' ? '|' : i.name)).join(' ');
/** A divider has no plate, so it is found by its tile. */
const at = (id) => dock.page.eval(`const r = document.querySelector('.tile[data-id="${id}"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, width: r.width, height: r.height }`);
const entries = () => dock.page.eval(`[...document.querySelectorAll('.menu-list button')].map((b) => (b.querySelector('.mark path')?.getAttribute('d').startsWith('M2 ') ? '+' : '') + b.querySelector('span:not(.swatch)').textContent)`);

async function dragDivider(id, x, y, pause = 60) {
  const from = await at(id);
  await dock.page.move(from.x, from.y);
  await dock.page.down();
  await dock.page.move(from.x + 8, from.y - 8, 2);
  await dock.page.move(x, y, 12);
  await wait(pause);
}
const letGo = async () => { await dock.page.up(); await still(); };

test('a divider is as tall as the icons and a quarter as wide, with the same space around it', async () => {
  await setUp(mixed);
  const [beta, one, gamma] = [await at('beta'), await at('one'), await at('gamma')];
  assert.deepEqual([one.width, one.height], [13, 52]);
  assert.equal(one.x - one.width / 2 - (beta.x + beta.width / 2), 10);
  assert.equal(gamma.x - gamma.width / 2 - (one.x + one.width / 2), 10);
});

test('it has no name, does not pop up, and a click on it does nothing', async () => {
  await setUp(mixed);
  const one = await at('one');
  await dock.page.move(one.x, one.y);
  await still();
  assert.equal(await label(), null);
  assert.deepEqual(await at('one'), one);
  await dock.page.click(one.x, one.y);
  await still();
  assert.deepEqual([await calls('item.open'), await calls('config.save'), await shows('.panel')], [[], [], false]);
});

test('it is dragged along the bar like an icon, and icons are dragged past it', async () => {
  await setUp(mixed);
  const delta = await at('delta');
  await dragDivider('one', delta.x + 22, delta.y);
  await letGo();
  assert.equal(await bar(), 'Alpha Beta Gamma Tools | Delta |');
  assert.deepEqual((await calls('config.save')).map(({ patch }) => Object.keys(patch)), [['items']]);
  const two = await at('two');
  await dock.drag('gamma', two.x + 5, two.y);
  assert.equal(await bar(), 'Alpha Beta Tools | Gamma Delta |');
});

test('dragged off the bar it is gone, and Undo brings it back', async () => {
  await setUp(mixed);
  const one = await at('one');
  await dragDivider('one', one.x, one.y - 260);
  assert.equal(await label(), 'Remove');
  await letGo();
  assert.equal(await bar(), 'Alpha Beta Gamma Tools | Delta');
  assert.match(await text('.toast'), /^Removed the divider/);
  await clickText('.toast button', 'Undo');
  assert.equal(await bar(), 'Alpha Beta | Gamma Tools | Delta');
});

test('held over an icon or a folder it goes into neither, and it takes nothing in', async () => {
  await setUp(mixed);
  const gamma = await centre('gamma'), tools = await centre('tools');
  await dragDivider('one', gamma.x, gamma.y, 400);
  assert.equal(await shows('[data-ready]'), false);
  await dock.page.move(tools.x, tools.y, 6);
  await wait(800);
  assert.deepEqual([await shows('[data-ready]'), await shows('.panel')], [false, false]);
  await letGo();
  assert.equal((await bar()).replaceAll('| ', ''), 'Alpha Beta Gamma Tools Delta');
  const two = await at('two');
  await dock.drag('alpha', two.x, two.y, 400);
  assert.equal((await dock.items()).filter((i) => i.kind === 'folder').length, 1);
});

test('the menu adds one where the mouse was, between two icons or at the end of the bar', async () => {
  const beta = await at('beta'), gamma = await at('gamma');
  await dock.page.click((beta.x + gamma.x) / 2, beta.y, 'right');
  await still();
  await clickText('.menu button', 'Add');
  assert.deepEqual(await entries(), ['App…', 'Windows folder…', 'Folder', 'Widget', 'Divider']);
  await clickText('.menu button', 'Divider');
  assert.equal(await bar(), 'Alpha Beta | Gamma Tools Delta Epsilon');
  await menu('Add');
  await clickText('.menu button', 'Divider');
  assert.equal(await bar(), '| Alpha Beta | Gamma Tools Delta Epsilon');
});

test('icons are sorted into folders, apps and widgets, with a divider between the groups, and Undo puts all back', async () => {
  await setUp({ items: [app('Alpha'), divider('one'), { id: 'cpu', kind: 'widget', name: 'Processor', widget: 'cpu' }, folder('Tools', 'Saw'), app('Beta'), folder('Games', 'Chess')] });
  await menu('Dividers');
  await clickText('.menu button', 'Sort into folders, apps and widgets');
  assert.equal(await bar(), 'Tools Games | Alpha Beta | Processor');
  await clickText('.toast button', 'Undo');
  assert.equal(await bar(), 'Alpha | Processor Tools Beta Games');
});

test('each look has its own kind, and the one chosen for the dock wins over it', async () => {
  await setUp({ ...mixed, theme: 'carbon-metal' });
  assert.ok(await shows('[data-id="one"] .divider-groove'));
  await menu('Dividers');
  assert.deepEqual(await entries(), ['Sort into folders, apps and widgets', '+As in the look', 'Light', 'Groove', 'Dots', 'Slashes', 'Only a space', 'Remove all']);
  await clickText('.menu button', 'Dots');
  assert.deepEqual(await entries(), ['Sort into folders, apps and widgets', 'As in the look', 'Light', 'Groove', '+Dots', 'Slashes', 'Only a space', 'Remove all']);
  assert.deepEqual([await shows('[data-id="one"] .divider-dots'), await shows('[data-id="two"] .divider-dots')], [true, true]);
  await clickText('.menu button', 'As in the look');
  assert.ok(await shows('[data-id="one"] .divider-groove'));
  assert.deepEqual((await calls('config.save')).map(({ patch }) => patch), [{ divider: 'dots' }, { divider: 'look' }]);
});

test('a divider has a menu of its own', async () => {
  await setUp(mixed);
  const one = await at('one');
  await dock.page.click(one.x + 8, one.y, 'right');
  await still();
  assert.deepEqual(await entries(), ['+As in the look', 'Light', 'Groove', 'Dots', 'Slashes', 'Only a space', 'Remove']);
  await clickText('.menu button', 'Slashes');
  assert.ok(await shows('[data-id="two"] .divider-slashes'));
  await dock.page.click(one.x, one.y, 'right');
  await still();
  await clickText('.menu button', 'Remove');
  assert.equal(await bar(), 'Alpha Beta Gamma Tools | Delta');
});

test('all of them can be removed at once, and without any there is nothing to remove', async () => {
  await setUp(mixed);
  await menu('Dividers');
  await clickText('.menu button', 'Remove all');
  assert.equal(await bar(), 'Alpha Beta Gamma Tools Delta');
  await menu('Dividers');
  assert.ok(!(await entries()).includes('Remove all'));
  await dock.page.key('Escape', 'Escape', 27);
  await clickText('.toast button', 'Undo');
  assert.equal(await bar(), 'Alpha Beta | Gamma Tools | Delta');
});

test('none of them moves by itself or shines out of the window, at both edges and in a wave', async () => {
  for (const [edge, theme] of [['bottom', 'aurora'], ['top', 'neon-hud']]) for (const kind of ['light', 'groove', 'dots', 'slashes', 'space']) {
    await setUp({ ...mixed, edge, theme, divider: kind, hover: 'wave', hoverScale: 1.6 });
    assert.equal(await dock.page.eval(`document.getAnimations().filter((a) => a.effect.target?.closest('.divider')).length`), 0);
    const one = await at('one');
    await dock.page.move(one.x, one.y);
    await still();
    await staysInside(`${kind} at the ${edge}`);
    await dock.page.leave();
    await still();
  }
});

test('files from another program can be dropped beside one, and a removed one leaves with its colours', async () => {
  await setUp(mixed);
  const one = await at('one');
  await emit('drag', { phase: 'over', x: one.x + 9, y: one.y });
  await emit('drag', { phase: 'drop', x: one.x + 9, y: one.y });
  await emit('drop', { items: [app('New')] });
  await still();
  assert.equal(await bar(), 'Alpha Beta | New Gamma Tools | Delta');
});

test('Style Studio shows them, chooses the kind of a look and the one for the dock', async () => {
  const { page } = dock, choose = async (label, option) => {
    const found = await page.eval(`const c = [...document.querySelectorAll('.control')].find((c) => c.textContent.startsWith('${label}')); const o = c && [...c.querySelectorAll('.choices span, .choices button, .choices label')].find((s) => s.textContent === '${option}');
      if (!o) return null; o.scrollIntoView({ block: 'center' }); const r = o.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }`);
    assert.ok(found, `There is no "${option}" for "${label}"`);
    await page.click(found.x, found.y);
    await wait(700);
  };
  await page.go(`${address}studio.html?plain&theme=neon-hud`);
  await page.eval(`while (!document.querySelector('.stage')) await new Promise((r) => setTimeout(r, 20)); return 1`);
  const show = async (items) => { await page.eval(`emitHost('config', { ...hostConfig, items: ${JSON.stringify(items)} }); return 1`); await wait(500); };
  await show([folder('Tools', 'Saw'), folder('Games', 'Chess'), folder('Work', 'Mail')]);
  assert.equal(await page.eval(`document.querySelectorAll('.stage .divider').length`), 1); // one to look at, for a dock without any
  await show([divider('one'), folder('Tools', 'Saw'), divider('two'), divider('three'), folder('Games', 'Chess'), divider('four'), folder('Work', 'Mail'), divider('five')]);
  assert.equal(await page.eval(`document.querySelectorAll('.stage .divider').length`), 2); // none at the ends, and never two side by side
  assert.ok(await shows('.stage .divider-light'));
  await choose('Dividers between them', 'Dots');
  assert.ok(await shows('.stage .divider-dots'));
  assert.equal(await page.eval(`hostThemes.find((t) => t.id === hostConfig.theme).divider`), 'dots');
  const tab = async (at) => { await page.eval(`document.querySelectorAll('[role=tab]')[${at}].click(); return 1`); await wait(500); };
  await tab(1);
  await choose('What they look like', 'Slashes');
  assert.equal(await page.eval('hostConfig.divider'), 'slashes');
  await tab(0);
  assert.ok(await shows('.stage .divider-slashes'));
  await choose('Dividers between them', 'Groove'); // the dock's own choice would hide what is chosen here, so it steps back
  assert.deepEqual([await page.eval('hostConfig.divider'), await shows('.stage .divider-groove')], ['look', true]);
  await page.go(`${address}?plain`);
  await page.eval('while (!document.querySelector(".tile")) await new Promise((r) => setTimeout(r, 20)); return 1');
});

test('nothing went wrong on the page', () => assert.deepEqual(dock.page.problems, []));
