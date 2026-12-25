// Nothing may be drawn where the dock has no window: everything that floats, grows or lights up.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { app, folder, useDock } from './setup.mjs';

const dock = useDock();
const { centre, click, clickText, drag, emit, setUp, staysInside, still } = dock;

for (const edge of ['bottom', 'top']) {
  test(`menus, messages and the icon picker stay inside too, at the ${edge}`, async () => {
    await setUp({ edge, showSystemInfo: true });
    await emit('system', { driveFree: 120e9, gpu: 12, cpu: 34 });
    await still();
    await staysInside('system info');
    await click('alpha', 'right');
    await staysInside('menu');
    await clickText('.menu button', 'Change icon');
    await staysInside('icon picker');
    await emit('dismiss', 'key');
    await emit('toast', 'Something to say');
    await still();
    await staysInside('message');
  });
}

for (const edge of ['bottom', 'top']) {
  test(`a bar widened by the wave stays inside, at the ${edge}`, async () => {
    await setUp({ edge, theme: 'neon-hud', hover: 'wave', hoverScale: 1.4 }); // corner brackets reach furthest out
    const { x, y } = await centre('gamma');
    await dock.page.move(x, y);
    await still();
    await staysInside('wave');
    const delta = await centre('delta');
    await drag('beta', delta.x + 28, delta.y); // and the mouse stays where it let go
    await staysInside('after a drop');
  });
}

// The first is still fading away while the second opens. It must not take the window away from under it.
const oneAfterAnother = {
  'menu': async () => { await click('alpha', 'right'); await click('beta', 'right'); },
  'folder': async () => { await click('tools'); await click('games'); },
  'message': async () => { await emit('toast', 'One thing'); await emit('toast', 'And another'); await still(); },
};
for (const [what, open] of Object.entries(oneAfterAnother)) {
  test(`a ${what} that takes the place of another stays inside`, async () => {
    await setUp({ items: [app('Alpha'), app('Beta'), folder('Tools', 'Hammer', 'Saw'), folder('Games', 'Chess', 'Go')] });
    await open();
    await staysInside(what);
  });
}

// The bars with the least space around their icons, where light reaches out furthest.
for (const edge of ['bottom', 'top']) {
  test(`the light on an icon stays inside, at the ${edge}`, async () => {
    for (const hoverLight of ['glow', 'ring', 'rim', 'beam', 'shine', 'sparks', 'glitch']) {
      await setUp({ edge, theme: 'aurora', hover: 'lift', hoverScale: 1.5, hoverLight });
      const { x, y } = await centre('beta');
      await dock.page.move(x, y);
      await still();
      for (const share of [0.45, 0.8]) { // as far out as it gets, and not whatever moment the picture happens to catch
        await dock.page.eval(`document.getAnimations().forEach((a) => { a.pause(); a.currentTime = ${share} * a.effect.getComputedTiming().duration; }); return 1`);
        await staysInside(`${hoverLight} at ${share}`);
      }
    }
  });
}

test('nothing went wrong behind the scenes', () => assert.deepEqual(dock.page.problems, []));
