// What the tests of the bar at the top share: its page in a real browser (headless Edge), and what a person does with it.
import assert from 'node:assert/strict';
import { after, before, beforeEach } from 'node:test';
import { staysInside } from './desk-setup.mjs';
import { startBrowser } from './page.mjs';
import { address, startServer } from './setup.mjs';

/** As wide as the screen, and high enough for menus. */
export const WIDTH = 1600, HEIGHT = 460;

/** A program that is open. Its windows are counted through: the first program has 11, 12 …, the second 21, 22 … */
export const programs = (...list) => list.map(([name, windows, items = []], i) => ({
  id: `${name.toLowerCase()}.exe`, name, picture: `apps?${name}`, items,
  windows: windows.map((w, n) => ({ id: (i + 1) * 10 + n + 1, ...(typeof w === 'string' ? { title: w } : w) })),
}));

/** The page of the bar for all tests of a file. Each test gets it freshly loaded. */
export function useTop() {
  let page, browser, stopServer;
  const run = (code) => page.eval(`${code}; return 1`);

  const top = {
    get page() { return page; },
    get browser() { return browser; },

    async setUp(open, { theme = 'classic-red', animations = 1, items, ...more } = {}) {
      const bar = { on: true, theme: '', autoHide: false, narrow: false, apps: [], others: true, ...more };
      await run(`hostAnswers['open.list'] = () => ${JSON.stringify(open)}`);
      await top.emit('config', { theme, animations, top: bar, ...(items && { items }) });
      await top.emit('open', open);
      await top.still();
      await top.forget();
    },

    /** Waits until nothing has moved for a few drawn frames, and the window has shrunk back to the bar. */
    still: () => page.eval(`
      const settled = () => { const { bar, rects } = window.areas; return rects.some((r) => r[0] >= bar[0] - 8 && r[0] + r[2] <= bar[0] + bar[2] + 8); };
      const look = () => [...document.querySelectorAll('.window, .lamp, .ground, .bar, .floating, .edge-line')]
        .map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height, getComputedStyle(e).opacity].join(); }).join() + JSON.stringify(window.areas);
      let before = '', same = 0;
      for (const end = performance.now() + 15000; same < 5 && performance.now() < end;) {
        await new Promise(requestAnimationFrame);
        const now = look();
        same = now === before && settled() && !document.querySelector('.bar:is([data-waiting], [data-behind])') ? same + 1 : 0;
        before = now;
      }
      return 1`),

    emit: (event, data) => run(`emitHost('${event}', ${JSON.stringify(data)})`),
    /** Decides what the program answers from now on. */
    answer: (method, result) => run(`hostAnswers['${method}'] = () => (${JSON.stringify(result)})`),
    calls: (method) => page.eval(`hostCalls.filter((c) => c[0] === '${method}').map((c) => c[1] ?? null)`),
    forget: () => run('hostCalls.length = 0'),
    areas: () => page.eval('areas'),
    config: () => page.eval('hostConfig'),
    bar: () => page.eval('hostConfig.top'),

    /** The buttons from left to right. */
    buttons: () => page.eval(`return [...document.querySelectorAll('.window')].map((e) => { const r = e.getBoundingClientRect(); return { id: Number(e.dataset.id), x: r.x, width: r.width, text: e.innerText.trim() }; }).sort((a, b) => a.x - b.x)`),
    ids: async () => (await top.buttons()).map((b) => b.id).join(' '),
    async place(id) { return (await top.buttons()).find((b) => b.id === id); },
    text: (selector) => page.eval(`document.querySelector('${selector}')?.innerText.replace(/\\s+/g, ' ').trim() ?? null`),
    shows: (selector) => page.eval(`!!document.querySelector('${selector}')`),
    count: (selector) => page.eval(`document.querySelectorAll('${selector}').length`),
    /** What a menu offers, with a + before what is ticked. */
    menuList: () => page.eval(`[...document.querySelectorAll('.menu-list > *')].map((e) => (e.tagName === 'HR' ? '-' : e.tagName === 'H5' ? '# ' + e.textContent : (e.querySelector('.mark path')?.getAttribute('d').startsWith('M2') ? '+' : '') + e.querySelector('span:not(.swatch)').textContent)).join(' | ')`),

    /** Points at a window, at the left end of its button. */
    async point(id) {
      const { x } = await top.place(id);
      await page.move(x + 14, 18);
    },
    async click(id, button, y = 18) {
      const { x } = await top.place(id);
      await page.click(x + 14, y, button);
      await top.still();
    },
    async press(selector, wanted = '') {
      const at = await page.eval(`const wanted = ${JSON.stringify(wanted)}, all = [...document.querySelectorAll('${selector}')], e = all.find((e) => (e.querySelector('span:not(.swatch)') ?? e).textContent === wanted) ?? all.find((e) => e.textContent.includes(wanted)); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }`);
      assert.ok(at, `There is no "${wanted}" in ${selector}: ${await top.text(selector)}`);
      await page.click(at.x, at.y);
      await top.still();
    },
    /** Opens the menu of a window, or that of the bar at its free end, and what is chosen in it one after the other. */
    async menu(id, ...choices) {
      if (id) await top.click(id, 'right');
      else {
        const [x, , width] = (await top.areas()).bar;
        await page.click(x + width - 9, 18, 'right');
        await top.still();
      }
      for (const choice of choices) await top.press('.menu button', choice);
    },

    staysInside: (state) => staysInside(page, WIDTH, HEIGHT, state),
  };

  before(async () => {
    [stopServer, browser] = await Promise.all([startServer(), startBrowser(WIDTH, HEIGHT)]);
    page = await browser.open('about:blank');
  });
  after(async () => {
    await browser?.close();
    stopServer?.();
  });
  beforeEach(async () => {
    await page.leave();
    await page.go(`${address}top.html?plain`);
    await page.eval(`while (!window.hostNotes || !document.querySelector('.top')) await new Promise((r) => setTimeout(r, 20));
      for (const method of ['show', 'close', 'another', 'keep']) hostAnswers['open.' + method] = () => {}; // what is open is up to the test
      return 1`);
  });
  return top;
}
