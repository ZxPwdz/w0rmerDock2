// Style Studio in a real browser, with the program played by src/Ui/src/bridge/mock.ts.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { startBrowser } from './page.mjs';
import { address, startServer } from './setup.mjs';

let page, browser, stopServer;

before(async () => {
  [stopServer, browser] = await Promise.all([startServer(), startBrowser(1080, 760)]);
  page = await browser.open(`${address}studio.html?plain&theme=neon-hud`);
});
after(async () => { await browser?.close(); stopServer?.(); });
beforeEach(async () => {
  await page.go(`${address}studio.html?plain&theme=neon-hud`);
  await page.eval('while (!document.querySelector(".group")) await new Promise((r) => setTimeout(r, 20)); return 1');
});

/** Waits until what was changed has been saved. */
const saved = () => page.eval('await new Promise((r) => setTimeout(r, 650)); return 1');
const calls = (method) => page.eval(`hostCalls.filter((c) => c[0] === '${method}').map((c) => c[1])`);
const theme = () => page.eval('hostThemes.find((t) => t.id === hostConfig.theme)');
const title = () => page.eval(`document.querySelector('.look-head h2')?.firstChild.textContent ?? document.querySelector('.look-name').value`);

async function click(selector, text = '') {
  const at = await page.eval(`
    const e = [...document.querySelectorAll('${selector}')].find((e) => (e.getAttribute('aria-label') ?? e.textContent).includes('${text}'));
    if (!e) return null;
    e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }`);
  assert.ok(at, `There is no ${selector} "${text}"`);
  await page.click(at.x, at.y);
}

/** Puts the keyboard on a control by its label. */
const focus = (label) => page.eval(`
  const l = [...document.querySelectorAll('.control > label')].find((l) => l.firstChild.textContent === '${label}');
  document.getElementById(l.htmlFor).focus();
  return document.activeElement.value`);
const value = (label) => focus(label);
const press = async (key, times = 1, modifiers = 0, keyCode = 0) => { for (let i = 0; i < times; i++) await page.key(key, key, keyCode || { ArrowRight: 39, ArrowLeft: 37, Enter: 13 }[key], modifiers); };

test('picking a look puts it on the dock', async () => {
  await click('.look', 'Living Energy');
  await saved();
  assert.equal(await title(), 'Living Energy');
  assert.deepEqual((await calls('config.save')).at(-1), { patch: { theme: 'living-energy' } });
  assert.deepEqual(await calls('theme.save'), []);
});

test('changing a look that comes with the dock makes one copy, shown at once and then saved', async () => {
  assert.equal(await focus('Glow size'), '22');
  await press('ArrowRight', 6);
  assert.equal(await title(), 'My Neon HUD');
  await saved();
  assert.equal((await calls('theme.preview')).at(-1).theme, null, 'nothing is left hanging as a preview');
  assert.ok((await calls('theme.preview')).some(({ theme }) => theme?.glow === 28));

  const looks = await page.eval('hostThemes.filter((t) => /^(my )?neon hud$/i.test(t.name)).map((t) => [t.id, t.glow, !!t.builtIn])');
  assert.deepEqual(looks, [['neon-hud', 22, true], ['my-neon-hud', 28, false]]);
  assert.equal(await page.eval('hostConfig.theme'), 'my-neon-hud');
  // From now on the same look is changed.
  await press('ArrowRight', 1);
  await saved();
  assert.equal((await theme()).glow, 29);
  assert.equal(await page.eval('hostThemes.filter((t) => /^(my )?neon hud$/i.test(t.name)).length'), 2);
});

test('undo takes back a whole move, and redo brings it back', async () => {
  await page.eval('performance.now = () => 5000; return 1'); // steps more than a second apart count as two moves, and a busy PC can be that slow
  await focus('Glow size');
  await press('ArrowRight', 5);
  await click('.presets button', 'Gold');
  await saved();
  assert.deepEqual([(await theme()).accent, (await theme()).glow], ['#ffc400', 27]);
  await press('z', 1, 2, 90);
  assert.equal((await page.eval(`getComputedStyle(document.querySelector('.studio')).getPropertyValue('--accent')`)).trim(), '#00f0ff');
  await press('z', 1, 2, 90);
  assert.equal(await value('Glow size'), '22');
  await press('y', 1, 2, 89);
  await saved();
  assert.deepEqual([(await theme()).accent, (await theme()).glow], ['#00f0ff', 27]);
  assert.equal(await title(), 'My Neon HUD');
});

test('exact values and colour codes can be typed', async () => {
  await click('input[aria-label="Glow size, exact"]');
  await page.type('40');
  await press('Enter');
  await click('input[aria-label="Accent, code"]');
  await page.type('12ab34');
  await saved();
  const { glow, accent, accent2 } = await theme();
  assert.deepEqual([glow, accent, accent2], [40, '#12ab34', '#ff2bd6']);
});

test('a look can be renamed, duplicated and, after asking, deleted', async () => {
  await click('.button', 'Duplicate');
  await saved();
  assert.equal(await title(), 'Neon HUD 2');
  await page.eval(`document.querySelector('.look-name').select(); document.querySelector('.look-name').focus(); return 1`);
  await page.type('Night City');
  await saved();
  assert.equal((await theme()).name, 'Night City');

  await click('.look-head .button', 'Delete');
  assert.deepEqual(await calls('theme.delete'), []);
  await click('.confirm .button', 'Delete');
  await saved();
  assert.deepEqual(await calls('theme.delete'), [{ id: 'neon-hud-2' }]);
  assert.equal(await page.eval(`hostThemes.some((t) => t.name === 'Night City')`), false);
  assert.ok(await theme(), 'the dock has another look');
});

test('a Photoshop skin brings its colours along and hides what it replaces', async () => {
  await page.eval(`hostAnswers['theme.picture'] = () => ({ file: 'mine.png', accent: '#ff1414', accent2: '#0095ff' }); return 1`);
  await click('.control .button', 'Photoshop skin: choose');
  await saved();
  const look = await theme();
  assert.deepEqual([look.id, look.skin, look.accent, look.accent2, look.accentFlow], ['my-neon-hud', 'mine.png', '#ff1414', '#0095ff', 'down']);
  const titles = await page.eval(`[...document.querySelectorAll('.group h3')].map((h) => h.textContent)`);
  assert.deepEqual(titles, ['Colours of menus and folders', 'Skin picture', 'Hover effects', 'Icon plates', 'Text']);
});

test('the dock tab changes only what was touched', async () => {
  await click('[role=tab]', 'Dock');
  await click('.switch', '');
  await focus('Dock size');
  await press('ArrowRight', 2);
  await click('.choices span', 'Wave');
  const patches = (await calls('config.save')).map(({ patch }) => patch);
  assert.deepEqual(patches.at(-1), { hover: 'wave' });
  assert.ok(patches.every((p) => Object.keys(p).length === 1));
  assert.equal(await page.eval('hostConfig.plateSize'), 54);
});

test('one slider turns down the animations of the whole dock, whatever its look', async () => {
  await click('[role=tab]', 'Dock');
  assert.equal(await focus('Intensity'), '1');
  await press('ArrowLeft', 10);
  assert.equal(await page.eval('hostConfig.animations'), 0.5);
  await click('[role=tab]', 'Looks');
  const effects = await page.eval(`[...document.querySelectorAll('.group')].find((g) => g.querySelector('h3').textContent === 'Living effects').textContent`);
  assert.ok(effects.includes('are at 50 % right now'), effects);
  await saved();
  assert.deepEqual(await calls('theme.save'), [], 'the look stays as it was made');
});

test('the special styles are a section of their own, and a copy of one is among yours', async () => {
  const section = (name) => page.eval(`[...document.querySelectorAll('.looks section')].filter((s) => s.querySelector('h4').textContent === '${name}').flatMap((s) => [...s.querySelectorAll('.look > span')].map((e) => e.textContent))`);
  const special = await section('Special styles');
  assert.equal(special.length, 10);
  assert.deepEqual((await section('CurseX')).map((name) => name.replace('CurseX // ', '')), ['Neon HUD', 'Dark Glass', 'Metal Core', 'Cyber Pulse', 'Elite', 'Crimson']);
  assert.deepEqual(special.slice(0, 3), ['ShadeGPT', 'Neon HUD // Overdrive', 'Neon HUD']);
  assert.ok((await section('More looks')).includes('Classic Red'));
  assert.deepEqual((await section('More looks')).filter((name) => special.includes(name)), []);
  await click('.look', 'Titanium');
  await saved();
  await click('.presets button', 'Green');
  await saved();
  assert.equal(await title(), 'My Titanium');
  assert.ok((await section('Yours')).includes('My Titanium'));
  assert.deepEqual(await section('Special styles'), special);
  assert.equal((await theme()).ends, 'steel', 'all of it is copied');
});

test('the light of a look shows again as soon as it is changed here', async () => {
  await click('[role=tab]', 'Dock');
  await click('.choices span', 'Sparks');
  assert.equal(await page.eval('hostConfig.hoverLight'), 'sparks');
  await click('[role=tab]', 'Looks');
  await click('.choices span', 'Neon ring');
  await saved();
  assert.deepEqual([await page.eval('hostConfig.hoverLight'), (await theme()).hoverLight], ['look', 'ring']);
});

test('bringing over version 1 asks before it replaces the icons', async () => {
  await click('[role=tab]', 'Dock');
  await click('.button', 'Bring over');
  assert.deepEqual(await calls('app.importV1'), []);
  await click('.confirm .button', 'Choose its settings');
  assert.equal((await calls('app.importV1')).length, 1);
});

test('every control has a name, for screen readers and the keyboard', async () => {
  for (const tab of ['Looks', 'Dock']) {
    await click('[role=tab]', tab);
    const nameless = await page.eval(`[...document.querySelectorAll('button, input')].filter((e) => !(e.getAttribute('aria-label') || e.textContent.trim() || e.labels?.length)).map((e) => e.outerHTML)`);
    assert.deepEqual(nameless, []);
  }
});

test('nothing went wrong behind the scenes', () => assert.deepEqual(page.problems, []));
