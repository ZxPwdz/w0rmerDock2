// The look with the hooded face: a logo that is taller than the bar, and the ring of light around an app that is started.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wait } from './page.mjs';
import { app, HEIGHT, useDock } from './setup.mjs';

const dock = useDock();
const { areas, calls, centre, click, emit, order, setUp, shows, staysInside, still } = dock;
const shade = (more) => setUp({ theme: 'shade-gpt', ...more });
/** From where to where the emblem can be seen. */
const emblem = () => dock.page.eval(`const r = [...document.querySelectorAll('.shade path')].map((e) => e.getBoundingClientRect()); return { top: Math.min(...r.map((b) => b.top)), bottom: Math.max(...r.map((b) => b.bottom)) }`);

// ---- the ring of light ----------------------------------------------------------------------------------------------------

/** From now on every ring stands still as soon as it opens, and is counted. */
const catchRings = () => dock.page.eval(`
  window.rings = 0; window.catcher?.disconnect();
  window.catcher = new MutationObserver((changes) => {
    if (!changes.some((c) => [...c.addedNodes].some((n) => n.classList?.contains('portal-front')))) return;
    rings++;
    document.getAnimations().forEach((a) => a.effect.target.closest('.portal') && a.pause());
  });
  catcher.observe(document.querySelector('.bar-layer'), { childList: true, subtree: true });
  return 1`);
const letGo = () => dock.page.eval(`catcher.disconnect(); document.getAnimations().forEach((a) => a.playState === 'paused' && a.play()); return 1`);
const at = (share) => dock.page.eval(`document.getAnimations().filter((a) => a.effect.target.closest('.portal')).forEach((a) => { const { delay, duration } = a.effect.getComputedTiming(); a.currentTime = delay + ${share} * duration; }); return 1`);

for (const edge of ['bottom', 'top']) {
  test(`an app that is started gets a ring of light, which stays inside and goes away again, at the ${edge}`, async () => {
    await shade({ edge, edgeMargin: 0 });
    const before = (await areas()).rects.length;
    await catchRings();
    await click('beta');
    assert.deepEqual(await calls('item.open'), [{ id: 'beta', admin: false }]);
    assert.equal(await dock.page.eval('rings'), 1);
    assert.equal(await dock.label(), null, 'its name would be in the way');
    for (const share of [0.12, 0.3, 0.55]) { await at(share); await staysInside(`ring at ${share}`); }

    const ring = await dock.page.eval(`const r = document.querySelector('.portal-ring').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }`), icon = await centre('beta');
    assert.ok(Math.abs(ring.x - icon.x) < 1.5 && Math.abs(ring.y - icon.y) < 1.5, JSON.stringify({ ring, icon }));
    await dock.page.leave();
    await letGo();
    await wait(1400);
    assert.equal(await shows('.portal'), false);
    await still();
    assert.equal((await areas()).rects.length, before);
  });
}

test('only something that starts gets the ring, and only while things may move', async () => {
  const items = [app('Alpha'), { id: 'tools', kind: 'folder', name: 'Tools', items: [app('Saw')] }, { id: 'clock', kind: 'widget', name: 'Clock', widget: 'clock' }, app('Beta')];
  await shade({ items });
  await emit('state', { running: [], folders: [], missing: ['alpha'], paused: false });
  await catchRings();
  for (const id of ['alpha', 'tools', 'clock']) { await click(id); await emit('dismiss', 'click'); await still(); }
  assert.equal(await dock.page.eval('rings'), 0);
  await emit('state', { missing: [] });

  await shade({ items, animations: 0 });
  await click('beta');
  await setUp({ items, theme: 'neon-hud' }); // a look without it
  await click('beta');
  assert.equal(await dock.page.eval('rings'), 0);
});

test('a second start moves the ring to the other app', async () => {
  await shade();
  await catchRings();
  await click('alpha');
  await click('delta');
  assert.deepEqual([await dock.page.eval('rings'), await dock.page.eval(`document.querySelectorAll('.portal-front').length`)], [2, 1]);
  assert.equal(await dock.page.eval(`document.querySelector('[data-launched]').dataset.id`), 'delta');
  await letGo();
});

// ---- the emblem ------------------------------------------------------------------------------------------------------------

for (const edge of ['bottom', 'top']) {
  test(`its emblem is not cut off by the ${edge} of the screen, and hides along with the bar`, async () => {
    await shade({ edge, edgeMargin: 0 });
    const { bar, rects } = await areas(), [x, y, width, height] = rects[1];
    assert.ok(y >= 0 && y + height <= HEIGHT && y < bar[1] && y + height > bar[1] + bar[3], JSON.stringify({ bar, emblem: rects[1] }));
    assert.ok(x > bar[0] && x + width < (await centre('alpha')).x, JSON.stringify(rects[1]));

    await shade({ edge, autoHide: true });
    for (const end = Date.now() + 5000; Date.now() < end && !(await calls('dock.away')).at(-1)?.on;) await wait(20);
    await still();
    const hidden = await emblem();
    assert.ok(edge === 'bottom' ? hidden.top >= HEIGHT : hidden.bottom <= 0, JSON.stringify(hidden));
    await staysInside('hidden');
  });
}

test('a right click on the emblem opens the menu of the bar, above it as well', async () => {
  await shade();
  const { rects } = await areas(), [x, y, width] = rects[1];
  await dock.page.click(x + width / 2, y + 24, 'right');
  await still();
  assert.ok(await shows('.menu'));
  assert.match(await dock.text('.menu'), /Looks/);
});

test('what is dropped on the logo comes first', async () => {
  await shade();
  const [x, y, , height] = (await areas()).bar;
  for (const phase of ['enter', 'over', 'drop']) await emit('drag', { phase, x: x + 200, y: y + height / 2 });
  await emit('drop', { items: [app('New')] });
  await still();
  assert.equal(await order(), 'New Alpha Beta Gamma Tools(Hammer Saw Drill) Delta Epsilon');
});

// ---- what it costs ---------------------------------------------------------------------------------------------------------

test('nothing is drawn while nothing moves, not even with the mouse resting on an icon', async () => {
  await dock.page.eval(`
    window.drawn = 0;
    for (const name of ['drawArrays', 'drawElements']) { const real = WebGL2RenderingContext.prototype[name]; WebGL2RenderingContext.prototype[name] = function (...a) { drawn++; return real.apply(this, a); }; }
    return 1`);
  const drawnIn = async (ms) => { const before = await dock.page.eval('drawn'); await wait(ms); return (await dock.page.eval('drawn')) - before; };
  const moving = () => dock.page.eval(`document.getAnimations().filter((a) => a.playState === 'running').map((a) => a.animationName ?? a.transitionProperty)`);
  await shade();
  await wait(500);
  assert.deepEqual([await drawnIn(700), await moving()], [0, []], 'at rest');

  const { x, y } = await centre('beta');
  await dock.page.move(x, y);
  assert.ok((await drawnIn(200)) > 2, 'the light goes to the icon');
  await wait(900);
  assert.deepEqual([await drawnIn(700), await moving()], [0, []], 'with the mouse on an icon');

  await click('beta');
  await wait(2600);
  assert.deepEqual([await drawnIn(700), await moving()], [0, []], 'after an app was started');
});

test('nothing went wrong behind the scenes', () => assert.deepEqual(dock.page.problems, []));
