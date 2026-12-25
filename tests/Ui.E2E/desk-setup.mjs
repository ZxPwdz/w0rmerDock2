// What the tests of the desktop panels share: their page in a real browser (headless Edge), and what a person does with it.
import assert from 'node:assert/strict';
import { after, before, beforeEach } from 'node:test';
import { startBrowser, wait } from './page.mjs';
import { address, startServer } from './setup.mjs';

export const WIDTH = 1600, HEIGHT = 1000;
export const ALT = 1, CTRL = 2;

/** A panel as it is saved. Its id is its kind, unless the test needs more than one. */
export const panel = (kind, x, y, more = {}) => ({ id: kind, kind, x, y, size: 1, ...more });

const GB = 2 ** 30;
/** What the program measures every two seconds. */
export const reading = (more = {}) => ({
  cpu: 12, gpu: 34, memory: 48, memoryUsed: 15.4 * GB, memoryTotal: 32 * GB, down: 2.5 * 2 ** 20, up: 3 * 1024,
  drives: [{ name: 'C:', label: 'System', free: 120 * GB, total: 480 * GB }, { name: 'D:', label: 'Games', free: 40 * GB, total: 930 * GB }], ...more,
});

/** Fails if anything visible lies outside of the area the page has reported: Windows would cut it off with a hard edge. */
export async function staysInside(page, width, height, state) {
  await page.eval(`document.documentElement.style.background = 'none'; return 1`); // no wallpaper, as in the real window
  await page.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  const { data } = await page.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
  const worst = await page.eval(`
    const picture = await createImageBitmap(await (await fetch('data:image/png;base64,${data}')).blob());
    const c = new OffscreenCanvas(${width}, ${height}).getContext('2d', { willReadFrequently: true });
    c.drawImage(picture, 0, 0);
    const seen = c.getImageData(0, 0, ${width}, ${height}).data.some((v, i) => i % 4 === 3 && v > 200);
    for (const [x, y, w, h] of areas.rects) c.clearRect(x, y, w, h);
    const { data } = c.getImageData(0, 0, ${width}, ${height});
    let opacity = 0, at = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > opacity) { opacity = data[i]; at = i >> 2; }
    return { seen, opacity, x: at % ${width}, y: Math.floor(at / ${width}), areas: areas.rects }`);
  assert.ok(worst.seen, `${state}: nothing was drawn at all`);
  assert.ok(worst.opacity <= 2, `${state}: ${JSON.stringify(worst)}`);
}

/** Counts everything a page does on its own from now on. "done" says how much it was. */
export const watch = (page) => page.eval(`
  window.done = { frames: 0, drawn: 0, changes: 0, calls: hostCalls.length };
  window.real ??= requestAnimationFrame;
  window.requestAnimationFrame = (f) => { done.frames++; return real(f); };
  window.draw ??= WebGL2RenderingContext.prototype.drawArrays;
  WebGL2RenderingContext.prototype.drawArrays = function (...a) { done.drawn++; return draw.apply(this, a); };
  window.observer?.disconnect();
  window.observer = new MutationObserver((list) => { done.changes += list.length; });
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  return 1`);
export const done = (page) => page.eval(`return { ...done, calls: hostCalls.length - done.calls }`);

/** The page of the desktop panels for all tests of a file. Each test gets it freshly loaded. */
export function useDesk() {
  let page, browser, stopServer;
  const run = (code) => page.eval(`${code}; return 1`);

  const desk = {
    get page() { return page; },
    get browser() { return browser; },

    /** @param notes The notes there are, by their id. */
    async setUp(panels, { notes = {}, ...config } = {}) {
      await run(`for (const [id, text] of Object.entries(${JSON.stringify(notes)})) hostNotes.files.set(id, { text, changed: new Date(Date.now() - 60000).toISOString() })`);
      await desk.emit('config', { theme: 'classic-red', deskLocked: false, ...config, desk: panels });
      await desk.still();
      await desk.forget();
    },

    /** Waits until nothing has moved for a few drawn frames and every frame has been painted. */
    still: () => page.eval(`
      const look = () => [...document.querySelectorAll('.desk-panel, .floating')]
        .map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height, getComputedStyle(e).opacity].join(); }).join() + JSON.stringify(window.areas);
      let before = '', same = 0;
      for (const end = performance.now() + 15000; same < 5 && performance.now() < end;) {
        await new Promise(requestAnimationFrame);
        const now = look();
        same = now === before && !document.querySelector('.desk-panel[data-waiting]') ? same + 1 : 0;
        before = now;
      }
      return 1`),

    emit: (event, data) => run(`emitHost('${event}', ${JSON.stringify(data)})`),
    calls: (method) => page.eval(`hostCalls.filter((c) => c[0] === '${method}').map((c) => c[1] ?? null)`),
    forget: () => run('hostCalls.length = 0'),
    areas: () => page.eval('areas'),
    /** The panels as they are saved, the last one in front. */
    saved: () => page.eval('hostConfig.desk'),
    note: (id) => page.eval(`hostNotes.files.get('${id}')?.text ?? null`),

    /** Where a panel is seen. */
    async place(id) {
      const { x, y, width, height } = await page.eval(`const r = document.querySelector('.desk-panel[data-id="${id}"]').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }`);
      return { x, y, width, height };
    },
    text: (selector) => page.eval(`document.querySelector('${selector}')?.innerText.replace(/\\s+/g, ' ').trim() ?? null`),
    texts: (selector) => page.eval(`[...document.querySelectorAll('${selector}')].map((e) => e.innerText.replace(/\\s+/g, ' ').trim())`),
    shows: (selector) => page.eval(`!!document.querySelector('${selector}')`),
    count: (selector) => page.eval(`document.querySelectorAll('${selector}').length`),
    /** What a panel shows, without the parts it only needs to measure. */
    says: (id) => page.eval(`document.querySelector('.desk-panel[data-id="${id}"]').innerText.replace(/\\s+/g, ' ').trim()`),

    mouse: (type, x, y, more = {}) => page.send('Input.dispatchMouseEvent', { type, x, y, ...more }),
    /** Takes hold of a panel at its rim, or at another spot of the page. */
    async hold(id, at) {
      const { x, y } = at ?? await desk.place(id).then((p) => ({ x: p.x + 7, y: p.y + 7 }));
      await desk.mouse('mouseMoved', x, y);
      await desk.mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 });
      return { x, y };
    },
    async pull(from, by, modifiers = 0, steps = 8) {
      for (let i = 1; i <= steps; i++) {
        await desk.mouse('mouseMoved', from.x + (by.x * i) / steps, from.y + (by.y * i) / steps, { buttons: 1, modifiers });
        await wait(8);
      }
      return { x: from.x + by.x, y: from.y + by.y };
    },
    async drag(id, x, y, { modifiers = 0, at } = {}) {
      const to = await desk.pull(await desk.hold(id, at), { x, y }, modifiers);
      await desk.mouse('mouseReleased', to.x, to.y, { button: 'left', clickCount: 1, modifiers });
      await desk.still();
    },
    async wheel(id, deltaY, modifiers = 0) {
      const { x, y, width, height } = await desk.place(id);
      await desk.mouse('mouseWheel', x + width / 2, y + height / 2, { deltaX: 0, deltaY, modifiers });
      await wait(30);
      await desk.still();
    },

    async click(selector, wanted = '') {
      const at = await page.eval(`const all = [...document.querySelectorAll('${selector}')], e = all.find((e) => (e.querySelector('span') ?? e).textContent === '${wanted}') ?? all.find((e) => e.textContent.includes('${wanted}')); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }`);
      assert.ok(at, `There is no "${wanted}" in ${selector}: ${await desk.text(selector)}`);
      await page.click(at.x, at.y);
      await desk.still();
    },
    /** Opens the menu of a panel, and what is chosen in it one after the other. */
    async menu(id, ...choices) {
      const { x, y } = await desk.place(id);
      await page.click(x + 8, y + 8, 'right');
      await desk.still();
      for (const choice of choices) await desk.click('.menu button', choice);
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
    await page.size(WIDTH, HEIGHT);
    await page.leave();
    await page.go(`${address}desk.html?plain`);
    await page.eval(`while (!window.hostNotes || !document.querySelector('.desk')) await new Promise((r) => setTimeout(r, 20)); localStorage.clear();
      hostAnswers['notes.open'] = () => {}; // or it would really open, in front of this page
      return 1`);
  });
  return desk;
}
