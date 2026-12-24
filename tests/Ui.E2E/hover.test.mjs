// What an icon does under the mouse, and making the whole dock larger or smaller.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { app, useDock } from './setup.mjs';

const dock = useDock();
const { areas, calls, centre, clickText, setUp, shows, still, text } = dock;

const tile = (id) => dock.page.eval(`
  const tile = document.querySelector('.dock [data-id="${id}"]'), light = tile.querySelector('.light'), r = tile.querySelector('.plate').getBoundingClientRect();
  return { at: tile.style.transform, width: r.width, height: r.height, y: r.y + r.height / 2,
    light: light && getComputedStyle(light).visibility === 'visible' ? light.className : null }`);
const patches = async () => (await calls('config.save')).map(({ patch }) => patch);
const size = () => dock.page.eval('hostConfig.plateSize');
const barSize = async () => (await areas()).bar.slice(2);

/** Opens the menu of the bar itself, at its left end, and a page of it. */
async function menu(name) {
  const [x, y, , height] = (await areas()).bar;
  await dock.page.click(x + 6, y + height / 2, 'right');
  await still();
  if (name) await clickText('.menu button', name);
}

async function hover(id) {
  const { x, y } = await centre(id);
  await dock.page.move(x + 14, y - 9);
  await still();
  return tile(id);
}

const movements = {
  pop: (before, now) => assert.ok(Math.abs(now.width - 52 * 1.4) < 1 && Math.abs(now.y - before.y) < 1),
  lift: (before, now) => assert.ok(before.y - now.y > 20, `only ${before.y - now.y} px`),
  tilt: (_, now) => assert.match(now.at, /rotateX\(\d.*rotateY\(\d/),
  jelly: (_, now) => assert.ok(Math.abs(now.width - 52 * 1.4) < 1 && Math.abs(now.height - now.width) < 1),
  none: (before, now) => assert.equal(now.at, before.at),
};
for (const [mode, check] of Object.entries(movements)) {
  test(`"${mode}" moves the icon under the mouse, and puts it back afterwards`, async () => {
    await setUp({ hover: mode, hoverScale: 1.4 });
    const before = await tile('beta'), others = await tile('gamma');
    check(before, await hover('beta'));
    assert.deepEqual(await tile('gamma'), others);
    await dock.page.leave();
    await still();
    assert.deepEqual(await tile('beta'), before);
  });
}

test('at the top of the screen icons lift off downwards', async () => {
  await setUp({ hover: 'lift', hoverScale: 1.4, edge: 'top' });
  const before = await tile('beta');
  assert.ok((await hover('beta')).y - before.y > 20);
});

test('jelly wobbles on the way', async () => {
  await setUp({ hover: 'jelly', hoverScale: 1.4 });
  const { x, y } = await centre('beta');
  await dock.page.eval(`
    window.shapes = [];
    const plate = document.querySelector('.dock [data-id="beta"] .plate');
    (function look() { const r = plate.getBoundingClientRect(); shapes.push(r.width / r.height); if (shapes.length < 60) requestAnimationFrame(look); })();
    return 1`);
  await dock.page.move(x, y);
  await still();
  const shapes = await dock.page.eval('shapes');
  assert.ok(Math.max(...shapes) > 1.03 && Math.min(...shapes) < 0.97, `between ${Math.min(...shapes)} and ${Math.max(...shapes)}`);
});

test('only the icon under the mouse lights up, in the way of the look', async () => {
  await setUp({ theme: 'steam-inspired' });
  assert.equal((await tile('beta')).light, null);
  assert.equal((await hover('beta')).light, 'light light-beam');
  assert.equal((await tile('alpha')).light, null);
  await setUp({ theme: 'classic-red' });
  assert.equal((await hover('beta')).light, null);
});

test('another light and movement can be chosen from the menu, for every look', async () => {
  await setUp({ theme: 'steam-inspired' });
  await menu('Hover effects');
  await clickText('.menu button', 'Neon ring');
  assert.ok(!(await shows('.menu')));
  assert.equal((await hover('beta')).light, 'light light-ring');
  await dock.page.eval(`emitHost('config', { theme: 'classic-red' }); return 1`);
  await still();
  assert.equal((await tile('beta')).light, 'light light-ring');
  await menu('Hover effects');
  await clickText('.menu button', 'Tilt');
  assert.deepEqual(await patches(), [{ hoverLight: 'ring' }, { hover: 'tilt' }]);
});

test('Ctrl and the mouse wheel change the size of the dock, and the wheel alone does nothing', async () => {
  const { x, y } = await centre('beta'), [width, height] = await barSize();
  const wheel = async (deltaY, modifiers) => {
    await dock.page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY, modifiers });
    await still();
  };
  await wheel(-120, 0);
  assert.deepEqual(await patches(), []);
  await wheel(-120, 2);
  assert.equal(await size(), 54);
  assert.ok((await text('.toast')).includes('Dock size 104'));
  for (let i = 0; i < 6; i++) await wheel(120, 2);
  assert.equal(await size(), 42);
  assert.equal(await dock.page.eval(`document.querySelectorAll('.toast').length`), 1, 'one message for all steps');
  const now = await barSize();
  assert.ok(Math.abs(now[0] / width - 42 / 52) < 0.01 && Math.abs(now[1] / height - 42 / 52) < 0.01, 'the bar is as much smaller as the icons');
  for (let i = 0; i < 9; i++) await wheel(-8, 2);
  assert.equal(await size(), 46, 'the small steps of a touchpad add up');
});

test('the menu with the sizes stays open while they are tried', async () => {
  await menu('Size');
  await clickText('.menu button', 'Smaller');
  await clickText('.menu button', 'Smaller');
  assert.equal(await size(), 48);
  await clickText('.menu button', 'Tiny');
  assert.equal(await size(), 28);
  assert.ok(Math.abs((await centre('beta')).width - 28) < 1);
  assert.equal(await dock.page.eval(`[...document.querySelectorAll('.menu button')].find((b) => b.querySelector('.mark:last-child') && b.textContent.includes('%')).textContent`), 'Tiny54 %');
  assert.ok(await shows('.menu'));
});

test('the dock grows no larger than the screen', async () => {
  await setUp({ plateSize: 40, items: Array.from({ length: 24 }, (_, i) => app(`App${i}`)) });
  await menu('Size');
  await clickText('.menu button', 'Huge');
  assert.ok((await text('.toast')).includes('the most that fits'));
  const most = await size(), [x, , width] = (await areas()).bar;
  assert.ok(most > 40 && most < 80 && x >= 8 && width <= 1300 - 16, `${most}: ${x}, ${width}`);
  await clickText('.menu button', 'Larger');
  assert.equal(await size(), most);
  await clickText('.menu button', 'Smaller');
  assert.equal(await size(), most - 2, 'the next step down shows at once');
});

test('the animations of the whole dock can be turned down, as far as a still picture', async () => {
  const animations = () => dock.page.eval('hostConfig.animations');
  const light = () => dock.page.eval(`return +getComputedStyle(document.querySelector('.tile[data-lit] .light')).opacity`);
  // The lower right edge of the bar, where the lightning runs, and neither the menu nor a message is in the way.
  const moves = async () => {
    const [x, y, width, height] = (await areas()).bar;
    const picture = async () => (await dock.page.send('Page.captureScreenshot', { format: 'png', clip: { x: x + width / 2, y: y + height - 24, width: width / 2, height: 40, scale: 1 } })).data;
    const before = await picture();
    await dock.page.wait(400);
    return before !== (await picture());
  };
  await setUp({ theme: 'cursex-crimson' });
  assert.ok(await moves());
  await hover('beta');
  assert.equal(await light(), 1);

  await menu('Animations');
  await clickText('.menu button', 'Weaker');
  await clickText('.menu button', 'Weaker');
  assert.equal(await animations(), 0.8);
  assert.ok((await text('.toast')).includes('Animations 80'));
  await clickText('.menu button', 'Calm');
  assert.equal(await animations(), 0.3);
  assert.ok(await shows('.menu'), 'it stays open to try another one');
  assert.ok(await moves());

  await clickText('.menu button', 'Off');
  assert.ok((await text('.toast')).includes('Animations off'));
  assert.ok(!(await moves()));
  await clickText('.menu button', 'Weaker');
  assert.equal(await animations(), 0);
  await clickText('.menu button', 'Medium');
  await dock.emit('dismiss', 'click');
  await still();
  await hover('beta');
  assert.ok(Math.abs((await light()) - 0.78) < 0.01, 'the light on the icon is softer as well');
});

test('the special styles stand apart at the top of the list, and can be tried on by pointing at them', async () => {
  const groups = () => dock.page.eval(`
    const groups = {};
    let title;
    for (const e of document.querySelector('.menu-list').children) if (e.tagName === 'H5') groups[title = e.textContent] = []; else groups[title].push(e.textContent);
    return groups`);
  const accent = () => dock.page.eval(`getComputedStyle(document.querySelector('.dock')).getPropertyValue('--accent')`);
  await menu('Looks');
  const list = await groups();
  assert.deepEqual(Object.keys(list).slice(0, 2), ['Special styles', 'More looks']);
  assert.equal(list['Special styles'].length, 10);
  assert.deepEqual(list['Special styles'].slice(0, 2), ['Neon HUD // Overdrive', 'Neon HUD']);
  assert.ok(list['More looks'].includes('Classic Red') && !list['More looks'].some((name) => list['Special styles'].includes(name)));

  const at = await dock.page.eval(`const r = [...document.querySelectorAll('.menu-list button')].find((b) => b.textContent === 'Titanium').getBoundingClientRect(); return { x: r.x + 30, y: r.y + 10 }`);
  await dock.page.move(at.x, at.y);
  await still();
  assert.equal(await accent(), '#ffab12');
  assert.deepEqual(await patches(), []);
  await dock.page.leave();
  await dock.emit('dismiss', 'click');
  await still();
  assert.equal(await accent(), '#ff0000', 'the old one is back');

  await menu('Looks');
  await clickText('.menu button', 'Solar Flare');
  assert.deepEqual(await patches(), [{ theme: 'solar-flare' }]);
});

test('nothing went wrong behind the scenes', () => assert.deepEqual(dock.page.problems, []));
