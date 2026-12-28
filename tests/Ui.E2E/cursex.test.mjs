// The CurseX family: frames with points or pulse bars, a logo with its name, and gauges that are instruments of their own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wait } from './page.mjs';
import { app, HEIGHT, useDock } from './setup.mjs';

const dock = useDock();
const { areas, centre, click, emit, menu, setUp, shows, staysInside, still, text } = dock;
const frames = ['neon-hud', 'dark-glass', 'metal-core', 'cyber-pulse', 'elite'].map((name) => `cursex-${name}`);
const memory = { id: 'memory', kind: 'widget', name: 'Memory', widget: 'memory' };
const load = (percent) => emit('system', { cpu: 23, gpu: 61, memory: percent, memoryUsed: percent * 0.16 * 2 ** 30, memoryTotal: 16 * 2 ** 30, driveFree: 2 ** 37 });
const hover = async (id) => { const { x, y } = await centre(id); await dock.page.move(x, y); await still(); };
/** A copy of a look that comes with the dock, with something changed. */
const changed = async (id, change) => {
  await dock.page.eval(`emitHost('themes', [...hostThemes.filter((t) => t.id !== 'mine'), { ...hostThemes.find((t) => t.id === '${id}'), id: 'mine', name: 'Mine', builtIn: false, group: undefined, ...${JSON.stringify(change)} }]); return 1`);
  return 'mine';
};
/** Where everything that matches can be seen, taken together. */
const box = (selector) => dock.page.eval(`const r = [...document.querySelectorAll('${selector}')].map((e) => e.getBoundingClientRect()); return r.length ? { left: Math.min(...r.map((b) => b.left)), right: Math.max(...r.map((b) => b.right)), top: Math.min(...r.map((b) => b.top)), bottom: Math.max(...r.map((b) => b.bottom)) } : null`);

// ---- gauges ---------------------------------------------------------------------------------------------------------------

for (const theme of frames) {
  test(`${theme}: its gauge has room between the icons, and stays inside the window at any size and edge`, async () => {
    const items = [app('Alpha'), memory, app('Beta'), { ...memory, id: 'cpu', widget: 'cpu' }];
    await setUp({ theme, items });
    await load(85);
    await still();
    const gauge = await box('[data-id="memory"] .instrument :is(circle:not(.within), .under)'), alpha = await box('[data-id="alpha"] .plate'), beta = await box('[data-id="beta"] .plate');
    assert.ok(gauge.left - alpha.right >= 3 && beta.left - gauge.right >= 3, JSON.stringify({ alpha, gauge, beta }));
    assert.ok(Math.abs(gauge.left - alpha.right - (beta.left - gauge.right)) < 1.5, 'it stands in the middle');

    // The largest pop there is, at the very end of the bar, with nothing between the bar and the edge of the screen.
    for (const edge of ['bottom', 'top']) {
      await setUp({ theme, items, edge, edgeMargin: 0, hoverScale: 2, hoverLight: edge === 'top' ? 'none' : 'look' });
      await load(100);
      await still();
      await staysInside(`at rest at the ${edge}`);
      await hover('cpu');
      await staysInside(`with the mouse on it at the ${edge}`);
      await dock.page.leave();
    }
  });
}

test('a gauge shows the load as an arc from the top, and what needs no gauge stays an icon', async () => {
  const items = [memory, { id: 'clock', kind: 'widget', name: 'Clock', widget: 'clock' }, { id: 'notes', kind: 'widget', name: 'Notes', widget: 'notes' }, app('Alpha')];
  await setUp({ theme: 'cursex-metal-core', items });
  const arc = () => dock.page.eval(`const e = document.querySelector('.instrument .load'); return e && [e.getAttribute('stroke-dasharray'), e.getAttribute('pathLength')].join()`);
  await load(42);
  await still();
  assert.deepEqual([await text('.instrument .value'), await text('.instrument .unit'), await arc(), await shows('.instrument[data-busy]')], ['42', 'RAM', '42 200,100', false]);
  await load(91);
  await still();
  assert.deepEqual([await text('.instrument .value'), await arc(), await shows('.instrument[data-busy]')], ['91', '91 200,100', true]);
  await load(null);
  await still();
  assert.deepEqual([await text('.instrument .value'), await arc()], ['–', null]);
  assert.deepEqual(await dock.page.eval(`[...document.querySelectorAll('.dock .tile .plate .widget')].map((e) => e.closest('.tile').dataset.id).sort().join()`), 'clock,notes');

  await setUp({ theme: 'classic-red', items }); // a look without instruments
  assert.equal(await shows('.instrument'), false);
});

test('the number of open windows stands in a badge of the colour of the look', async () => {
  const guest = [{ id: 'chess.exe', name: 'Chess', picture: 'apps?Chess', items: [], windows: [{ id: 1, title: 'One' }, { id: 2, title: 'Two' }] }];
  const badge = async (theme) => {
    await setUp({ theme, open: { apps: [], others: true } });
    await emit('open', guest);
    await still();
    return dock.page.eval(`const e = document.querySelector('.tile-count'), s = getComputedStyle(e); return [e.textContent, s.backgroundColor, s.color].join(' | ')`);
  };
  assert.equal(await badge('cursex-elite'), '2 | rgb(255, 20, 40) | rgb(255, 255, 255)');
  assert.equal(await badge(await changed('cursex-elite', { accent: '#ffe14d' })), '2 | rgb(255, 225, 77) | rgb(18, 18, 18)');
  assert.ok(!(await badge('classic-red')).includes('rgb(255, 0, 0) |'));
});

// ---- the logo ---------------------------------------------------------------------------------------------------------------

for (const theme of frames) {
  test(`${theme}: the logo has the space in front of the icons to itself, and only its emblem is left when that is short`, async () => {
    const free = async (name) => {
      const [x, y, , height] = (await areas()).bar, logo = await box('.cursex path'), first = await box('[data-id="alpha"] .plate');
      assert.ok(logo.left > x + 14 && logo.right < first.left - 8, `${name}: ${JSON.stringify({ x, logo, first })}`);
      assert.ok(Math.abs((logo.top + logo.bottom) / 2 - (y + height / 2)) < 2.5 && logo.top > y + 6 && logo.bottom < y + height - 6, `${name}: ${JSON.stringify({ y, height, logo })}`);
      return logo.right - logo.left;
    };
    await setUp({ theme });
    const whole = await free('whole');
    assert.ok(whole > 150 && whole < 185, `${whole}`);
    await setUp({ theme: await changed(theme, { logoRoom: theme === 'cursex-cyber-pulse' ? 130 : 90 }) });
    const short = await free('emblem');
    assert.ok(short > 45 && short < 60, `${short}`);
    await setUp({ theme: await changed(theme, { logoRoom: 0 }) });
    assert.equal(await shows('.cursex'), false);
    await staysInside('without the logo');
  });
}

test('its ring turns once when an app is started, unless the animations are off', async () => {
  const turning = () => dock.page.eval(`document.getAnimations().filter((a) => a.effect.target.closest('.cursex')).map((a) => a.animationName).sort().join()`);
  await setUp({ theme: 'cursex-dark-glass' });
  assert.equal(await turning(), '');
  const { x, y } = await centre('beta');
  await dock.page.click(x, y);
  await wait(120);
  assert.equal(await turning(), 'blades-flash,ring-on');
  await wait(1300);
  assert.equal(await turning(), '');

  await setUp({ theme: 'cursex-dark-glass', animations: 0 });
  await dock.page.click(x, y);
  await wait(120);
  assert.equal(await turning(), '');
});

// ---- the pulse bars --------------------------------------------------------------------------------------------------------

test('the pulse bars are not cut off by the top of the screen, and go away with a dock that hides', async () => {
  await setUp({ theme: 'cursex-cyber-pulse', edge: 'top', edgeMargin: 0 });
  const [, y] = (await areas()).bar;
  assert.ok(y >= 40 && y <= 44, `${y}`);
  await staysInside('at the top');
  await setUp({ theme: 'cursex-cyber-pulse', edge: 'bottom', edgeMargin: 0 });
  const [, below, , height] = (await areas()).bar;
  assert.equal(below + height, HEIGHT, 'at the bottom nothing is in their way');

  for (const edge of ['top', 'bottom']) {
    await setUp({ theme: 'cursex-cyber-pulse', edge, autoHide: true });
    for (const end = Date.now() + 5000; Date.now() < end && !(await dock.calls('dock.away')).at(-1)?.on;) await wait(20);
    await still();
    await staysInside(`hidden at the ${edge}`);
  }
});

// ---- the list of looks, and what it all costs -----------------------------------------------------------------------------

test('the family comes first in the list of looks', async () => {
  await menu('Looks');
  const list = await dock.page.eval(`[...document.querySelector('.menu-list').children].slice(0, 8).map((e) => (e.tagName === 'H5' ? '# ' : '') + e.textContent)`);
  assert.deepEqual(list, ['# CurseX', ...['Neon HUD', 'Dark Glass', 'Metal Core', 'Cyber Pulse', 'Elite', 'Crimson'].map((name) => `CurseX // ${name}`), '# Special styles']);
});

test('the looks that stand still cost nothing at rest, and the two that move are drawn at most 30 times a second', async () => {
  await dock.page.eval(`
    window.drawn = 0;
    for (const name of ['drawArrays', 'drawElements']) { const real = WebGL2RenderingContext.prototype[name]; WebGL2RenderingContext.prototype[name] = function (...a) { drawn++; return real.apply(this, a); }; }
    return 1`);
  const drawnIn = async (ms) => { const before = await dock.page.eval('drawn'); await wait(ms); return (await dock.page.eval('drawn')) - before; };
  const moving = () => dock.page.eval(`document.getAnimations().filter((a) => a.playState === 'running').map((a) => a.animationName ?? a.transitionProperty)`);
  for (const theme of frames) {
    const alive = theme.endsWith('neon-hud') || theme.endsWith('cyber-pulse');
    await setUp({ theme, items: [app('Alpha'), memory] });
    await load(85);
    await wait(600);
    const count = await drawnIn(1000);
    assert.ok(alive ? count > 5 && count <= 33 : count === 0, `${theme} was drawn ${count} times`);
    assert.deepEqual(await moving(), [], theme);
    if (!alive) continue;
    await setUp({ theme, items: [app('Alpha'), memory], animations: 0 });
    await wait(600);
    assert.equal(await drawnIn(700), 0, `${theme} without animations`);
  }
});

test('nothing went wrong behind the scenes', () => assert.deepEqual(dock.page.problems, []));
