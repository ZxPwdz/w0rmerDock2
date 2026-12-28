// What the tests of the dock page share: a dock in a real browser (headless Edge), and what a person does with it.
// Each test file has a browser of its own, so they run side by side: node tests/Ui.E2E/run.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { after, afterEach, before, beforeEach } from 'node:test';
import { startBrowser, wait } from './page.mjs';

export const address = `http://localhost:${process.env.DOCK_PORT ?? 5199}/`;
export const WIDTH = 1300, HEIGHT = 680;
export const app = (name) => ({ id: name.toLowerCase(), kind: 'app', name, target: `C:\\Apps\\${name}.exe` });
export const folder = (name, ...apps) => ({ id: name.toLowerCase(), kind: 'folder', name, items: apps.map(app) });

/** Uses the development server that is already running, or starts one. Returns how to stop it. */
export async function startServer() {
  const answers = () => fetch(address).then(() => true, () => false);
  if (await answers()) return () => {};
  const server = spawn('npm run dev', { cwd: resolve(import.meta.dirname, '../../src/Ui'), shell: true, stdio: 'ignore' });
  for (let i = 0; i < 100 && !(await answers()); i++) await wait(150);
  return () => spawn('taskkill', ['/pid', server.pid, '/t', '/f'], { stdio: 'ignore' });
}

/** Every test starts with: Alpha Beta Gamma [Tools: Hammer, Saw, Drill] Delta Epsilon */
const standard = {
  theme: 'classic-red', edge: 'bottom', hover: 'pop', hoverScale: 1.2, hoverLight: 'look', animations: 1, showNames: true, plateSize: 52, gap: 10, edgeMargin: 40,
  autoHide: false, showRunning: true, showSystemInfo: false, docks: null, dock: null, desk: [], deskLocked: false,
  divider: 'look', open: { apps: [], others: false }, top: { on: false, theme: '', autoHide: false, narrow: false, apps: [], others: true },
  items: [app('Alpha'), app('Beta'), app('Gamma'), folder('Tools', 'Hammer', 'Saw', 'Drill'), app('Delta'), app('Epsilon')],
};

/** The dock for all tests of a file. It is put back in order before each of them. */
export function useDock() {
  let page, browser, stopServer, clean = false;
  const run = (code) => page.eval(`${code}; return 1`);

  const dock = {
    get page() { return page; },

    async setUp(more = {}) {
      await run(`emitHost('config', ${JSON.stringify({ ...standard, ...more })}); emitHost('state', { running: [], folders: [], paused: false })`);
      await dock.still();
      await run('hostCalls.length = 0');
    },

    /** Waits until nothing has moved for a few drawn frames and the window has shrunk back to the bar. */
    still: () => page.eval(`
      const settled = () => { const { bar, rects } = window.areas; return rects.some((r) => r[0] >= bar[0] - 60 && r[2] <= bar[2] + 120); };
      const look = () => [...document.querySelectorAll('.tile, .panel-layer, .cell, .floating, .label, .leaving')]
        .map((e) => { const r = e.getBoundingClientRect(); return [e.className, r.x, r.y, r.width, getComputedStyle(e).opacity].join(); }).join() + JSON.stringify(window.areas);
      let before = '', same = 0;
      for (const end = performance.now() + 15000; same < 5 && performance.now() < end;) {
        await new Promise(requestAnimationFrame);
        const now = look();
        same = now === before && settled() && !document.querySelector('canvas[data-waiting]') ? same + 1 : 0;
        before = now;
      }
      return 1`),

    emit: (event, data) => run(`emitHost('${event}', ${JSON.stringify(data)})`),
    /** Decides what the program answers from now on, until the page is loaded again. */
    answer: (method, result) => run(`hostAnswers['${method}'] = () => (${JSON.stringify(result)})`),
    calls: (method) => page.eval(`hostCalls.filter((c) => c[0] === '${method}').map((c) => c[1])`),
    areas: () => page.eval('areas'),

    items: () => page.eval('hostConfig.items'),
    order: async () => (await dock.items()).map((i) => (i.kind === 'folder' ? `${i.name}(${i.items.map((x) => x.name).join(' ')})` : i.name)).join(' '),
    centre: (id) => page.eval(`const r = document.querySelector('.dock [data-id="${id}"] :is(.plate, .instrument)').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, width: r.width }`),
    text: (selector) => page.eval(`document.querySelector('${selector}')?.textContent ?? null`),
    label: () => page.eval(`document.querySelector('.label[data-shown]')?.textContent ?? null`),
    shows: (selector) => page.eval(`!!document.querySelector('${selector}')`),

    async click(id, button, modifiers) {
      const { x, y } = await dock.centre(id);
      await page.click(x, y, button, modifiers);
      await dock.still();
    },

    /** Opens the menu of the bar itself, at its left end, and a page of it. */
    async menu(name) {
      const [x, y, , height] = (await dock.areas()).bar;
      await page.click(x + 6, y + height / 2, 'right');
      await dock.still();
      if (name) await dock.clickText('.menu button', name);
    },

    async clickText(selector, wanted) {
      const at = await page.eval(`const e = [...document.querySelectorAll('${selector}')].find((e) => e.textContent.includes('${wanted}')); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }`);
      assert.ok(at, `There is no "${wanted}" in ${selector}: ${await dock.text(selector)}`);
      await page.click(at.x, at.y);
      await dock.still();
    },

    /** Fails if anything visible lies outside of the area the page has reported: Windows would cut it off with a hard edge. */
    async staysInside(state) {
      await page.eval(`document.documentElement.style.background = 'none'; return 1`); // no wallpaper, as in the real window
      await page.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
      const { data } = await page.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
      const worst = await page.eval(`
        const picture = await createImageBitmap(await (await fetch('data:image/png;base64,${data}')).blob());
        const c = new OffscreenCanvas(${WIDTH}, ${HEIGHT}).getContext('2d', { willReadFrequently: true });
        c.drawImage(picture, 0, 0);
        for (const [x, y, w, h] of areas.rects) c.clearRect(x, y, w, h);
        const { data } = c.getImageData(0, 0, ${WIDTH}, ${HEIGHT});
        let opacity = 0, at = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i] > opacity) { opacity = data[i]; at = i >> 2; }
        return { opacity, x: at % ${WIDTH}, y: Math.floor(at / ${WIDTH}), areas: areas.rects }`);
      assert.ok(worst.opacity <= 2, `${state}: ${JSON.stringify(worst)}`);
    },

    async pickUp(id) {
      const at = await dock.centre(id);
      await page.move(at.x, at.y);
      await page.down();
      await page.move(at.x + 8, at.y - 8, 2);
    },

    async drag(id, x, y, pause = 60) {
      await dock.pickUp(id);
      await page.move(x, y, 12);
      await wait(pause);
      await page.up();
      await dock.still();
    },
  };

  before(async () => {
    [stopServer, browser] = await Promise.all([startServer(), startBrowser(WIDTH, HEIGHT)]);
    page = await browser.open(`${address}?plain`);
  });
  after(async () => {
    await browser?.close();
    stopServer?.();
  });
  beforeEach(async () => {
    if (!clean) {
      await page.go(`${address}?plain`);
      await page.eval('while (!document.querySelector(".tile")) await new Promise((r) => setTimeout(r, 20)); return 1');
    }
    clean = false;
    await page.leave();
    await dock.emit('dismiss', 'click');
    await dock.setUp();
  });
  // After a failure, or with a message still showing, the next test starts with a new page.
  afterEach(async (t) => { clean = t.passed && !(await dock.shows('.toast')); });
  return dock;
}
