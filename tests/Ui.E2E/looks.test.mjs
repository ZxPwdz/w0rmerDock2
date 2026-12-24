// Nothing may be drawn where the dock has no window, or Windows would cut it off with a hard edge: every look that
// comes with the dock, and everything that floats.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { app, folder, HEIGHT, useDock, WIDTH } from './setup.mjs';

const dock = useDock();
const { centre, click, clickText, drag, emit, setUp, still } = dock;

const themes = resolve(import.meta.dirname, '../../themes');
const looks = readdirSync(themes).map((file) => JSON.parse(readFileSync(resolve(themes, file), 'utf8')));

/** Fails if anything visible lies outside of the area the page has reported. */
async function staysInside(state) {
  await dock.page.eval(`document.documentElement.style.background = 'none'; return 1`); // no wallpaper, as in the real window
  await dock.page.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  const { data } = await dock.page.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
  const worst = await dock.page.eval(`
    const picture = await createImageBitmap(await (await fetch('data:image/png;base64,${data}')).blob());
    const c = new OffscreenCanvas(${WIDTH}, ${HEIGHT}).getContext('2d', { willReadFrequently: true });
    c.drawImage(picture, 0, 0);
    for (const [x, y, w, h] of areas.rects) c.clearRect(x, y, w, h);
    const { data } = c.getImageData(0, 0, ${WIDTH}, ${HEIGHT});
    let opacity = 0, at = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > opacity) { opacity = data[i]; at = i >> 2; }
    return { opacity, x: at % ${WIDTH}, y: Math.floor(at / ${WIDTH}), areas: areas.rects }`);
  assert.ok(worst.opacity <= 2, `${state}: ${JSON.stringify(worst)}`);
}

for (const look of looks) {
  test(`${look.name} stays inside its window`, async () => {
    await setUp({ theme: look.id });
    await staysInside('at rest');
    const { x, y } = await centre('beta');
    await dock.page.move(x, y);
    await still();
    await staysInside('hovered');
    await click('tools');
    await staysInside('with a folder open');
  });
}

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

test('nothing went wrong behind the scenes', () => assert.deepEqual(dock.page.problems, []));
