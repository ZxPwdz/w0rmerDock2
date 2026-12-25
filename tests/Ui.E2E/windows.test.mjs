// Programs that are open, as icons at the end of the dock: which ones show, what they tell, and what can be done with them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wait } from './page.mjs';
import { address, app, folder, useDock } from './setup.mjs';

const dock = useDock();
const { answer, areas, calls, centre, click, clickText, drag, emit, items, label, menu, order, setUp, shows, still, staysInside, text } = dock;

const program = (name, titles, more = {}) => ({
  id: `${name.toLowerCase()}.exe`, name, picture: `apps?${name}`, items: [],
  windows: titles.map((t, i) => ({ id: name.charCodeAt(0) * 10 + i, ...(typeof t === 'string' ? { title: t } : t) })), ...more,
});
const chess = program('Chess', ['Chess']), brave = program('Brave', ['Tea', 'Weather', 'News']), zoom = program('Zoom', ['Meeting']);
const allowed = (...names) => ({ apps: names.map((name) => ({ id: `${name.toLowerCase()}.exe`, name, show: true })), others: false });
const everything = { apps: [], others: true };
/** The stand-in for the program has windows of its own, which it would tell about after a click. Here only the test says what is open. */
const show = async (open, more = {}) => {
  for (const what of ['show', 'close', 'another']) await answer(`open.${what}`, null);
  await setUp({ open: everything, ...more });
  await emit('open', open);
  await still();
};
/** The ids on the bar from left to right. */
const bar = () => dock.page.eval(`[...document.querySelectorAll('.tile')].sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x).map((t) => t.dataset.id).join(' ')`);
const own = 'alpha beta gamma tools delta epsilon';
const entries = () => dock.page.eval(`[...document.querySelectorAll('.menu-list button')].map((b) => (b.querySelector('.mark path')?.getAttribute('d').startsWith('M2 ') ? '+' : '') + b.querySelector('span:not(.swatch)').textContent)`);
const shown = async () => (await calls('open.show')).map((c) => c.window);

test('nothing shows as long as nothing is ticked', async () => {
  await emit('open', [chess, brave]);
  await still();
  assert.equal(await bar(), own);
});

test('what is allowed comes and goes at the end of the bar, behind a divider, and is never saved', async () => {
  const before = await areas();
  await show([chess, brave, zoom], { open: allowed('Zoom', 'Chess') });
  assert.equal(await bar(), `${own} open open chess.exe open zoom.exe`);
  assert.equal((await areas()).bar[2], before.bar[2] + 13 + 2 * 52 + 3 * 10);
  await emit('open', [chess, brave]);
  await still();
  assert.equal(await bar(), `${own} open open chess.exe`);
  await emit('open', []);
  await still();
  assert.equal(await bar(), own);
  assert.deepEqual(await areas(), before);
  assert.deepEqual(await calls('config.save'), []);
});

test('a program with an icon on the bar shows once, and one with an icon in a folder shows as well', async () => {
  await show([{ ...chess, items: ['beta'] }, { ...brave, items: ['saw'] }]);
  assert.equal(await bar(), `${own} open open brave.exe`);
});

test('an icon tells which program is in use, put away or calling, and how many windows it has', async () => {
  await show([program('Chess', [{ title: 'Chess', away: true }]), program('Brave', ['Tea', { title: 'News', front: true }]), program('Zoom', [{ title: 'Meeting', calls: true }]), program('Mail', ['Inbox'])]);
  const look = (name) => dock.page.eval(`const t = document.querySelector('[data-id="open ${name}.exe"]'), dot = getComputedStyle(t, '::after');
    return { state: t.dataset.state ?? '', dot: parseFloat(dot.width), opacity: getComputedStyle(t.querySelector('.tile-face')).opacity, count: t.querySelector('.tile-count')?.textContent ?? '', moves: dot.animationName !== 'none' }`);
  await wait(300);
  assert.deepEqual(await look('chess'), { state: 'away', dot: 5, opacity: '0.5', count: '', moves: false });
  assert.deepEqual(await look('brave'), { state: 'front', dot: 16, opacity: '1', count: '2', moves: false });
  assert.deepEqual(await look('zoom'), { state: 'calls', dot: 8, opacity: '1', count: '', moves: true });
  assert.deepEqual(await look('mail'), { state: '', dot: 5, opacity: '1', count: '', moves: false });
  await emit('config', { ...(await dock.page.eval('hostConfig')), animations: 0 });
  await still();
  assert.deepEqual(await look('zoom'), { state: 'calls', dot: 8, opacity: '1', count: '', moves: false });
});

test('it has the name of the program, and a click brings its window to the front or puts it away', async () => {
  await show([chess]);
  const { x, y } = await centre('open chess.exe');
  await dock.page.move(x, y);
  await still();
  assert.equal(await label(), 'Chess');
  await dock.page.click(x, y);
  await still();
  assert.deepEqual([await shown(), await calls('item.open'), await calls('live.open')], [[670], [], []]);
});

test('several windows are listed by their titles: a click shows one, its X closes it, and the list follows', async () => {
  await show([brave]);
  const titles = () => dock.page.eval(`[...document.querySelectorAll('.one-window')].map((w) => w.textContent).join(', ')`);
  await click('open brave.exe');
  assert.deepEqual([await titles(), await shown()], ['Tea, Weather, News', []]);
  await staysInside('the list of windows');
  await dock.page.eval(`document.querySelector('[aria-label="Close Weather"]').click(); return 1`);
  assert.deepEqual(await calls('open.close'), [{ windows: [661] }]);
  await emit('open', [{ ...brave, windows: [brave.windows[0], { ...brave.windows[2], title: 'Sports' }] }]);
  await still();
  assert.equal(await titles(), 'Tea, Sports');
  await clickText('.one-window button', 'Sports');
  assert.deepEqual([await shown(), await shows('.windows')], [[662], false]);
  await click('open brave.exe');
  await click('open brave.exe');
  assert.equal(await shows('.windows'), false); // a second click puts the list away
  await click('open brave.exe');
  await emit('open', []);
  await still();
  assert.equal(await shows('.windows'), false);
});

test('the wheel or Shift opens another window', async () => {
  await show([chess]);
  await click('open chess.exe', 'middle');
  await click('open chess.exe', 'left', 8);
  assert.deepEqual(await calls('open.another'), [{ app: 'chess.exe' }, { app: 'chess.exe' }]);
  assert.deepEqual(await shown(), []);
});

test('its menu keeps it on the dock, where it is an ordinary icon at the end of the own ones', async () => {
  await show([brave, zoom]);
  await click('open brave.exe', 'right');
  assert.deepEqual(await entries(), ['Tea', 'Weather', 'News', 'Open another', 'Keep on the dock', "Don't show it here", 'Close all its windows']);
  await answer('open.keep', { id: 'kept', kind: 'app', name: 'Brave', target: 'C:\\Apps\\Brave.exe' });
  await clickText('.menu button', 'Keep on the dock');
  assert.equal(await bar(), `${own} kept open open zoom.exe`);
  assert.equal(await order(), 'Alpha Beta Gamma Tools(Hammer Saw Drill) Delta Epsilon Brave');
  await clickText('.toast button', 'Undo');
  assert.equal(await order(), 'Alpha Beta Gamma Tools(Hammer Saw Drill) Delta Epsilon');
});

test('its menu takes it off the dock again, which can be undone', async () => {
  await show([chess, zoom]);
  await click('open chess.exe', 'right');
  assert.deepEqual(await entries(), ['Chess', 'Open another', 'Keep on the dock', "Don't show it here", 'Close']);
  await clickText('.menu button', 'show it here');
  assert.equal(await bar(), `${own} open open zoom.exe`);
  assert.deepEqual((await calls('config.save')).at(-1).patch, { open: { others: true, apps: [{ id: 'chess.exe', name: 'Chess', show: false }] } });
  await clickText('.toast button', 'Undo');
  assert.equal(await bar(), `${own} open open chess.exe open zoom.exe`);
});

test('none of them can be dragged, and what is dropped on them goes to the end of the own icons', async () => {
  await show([chess, zoom]);
  const alpha = await centre('alpha'), last = await centre('open zoom.exe');
  await drag('open zoom.exe', alpha.x, alpha.y);
  assert.equal(await bar(), `${own} open open chess.exe open zoom.exe`);
  const line = await dock.page.eval(`const r = document.querySelector('[data-id="open"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }`);
  await dock.page.move(line.x, line.y);
  await dock.page.down();
  await dock.page.move(line.x, line.y - 250, 8);
  assert.equal(await dock.page.eval(`!!document.querySelector('[data-dragging]')`), false);
  await dock.page.up();
  await drag('beta', last.x, last.y, 500);
  assert.equal(await bar(), 'alpha gamma tools delta epsilon beta open open chess.exe open zoom.exe');
  for (const phase of ['over', 'drop']) await emit('drag', { phase, x: last.x, y: last.y });
  await emit('drop', { items: [app('New')] });
  await still();
  assert.equal(await order(), 'Alpha Gamma Tools(Hammer Saw Drill) Delta Epsilon Beta New');
  assert.deepEqual([await shown(), await shows('.panel')], [[], false]);
});

test('the bar\'s menu has a tick for each program that is open and for all others', async () => {
  await emit('open', [chess, brave]);
  await answer('open.list', [chess, brave]);
  await setUp({ open: { apps: [{ id: 'zoom.exe', name: 'Zoom', show: true }], others: false } });
  await menu('Open windows');
  assert.deepEqual(await entries(), ['Chess', 'Brave', '+Zoom', 'All others']);
  await clickText('.menu button', 'Brave');
  assert.deepEqual([await entries(), await bar()], [['Chess', '+Brave', '+Zoom', 'All others'], `${own} open open brave.exe`]);
  await clickText('.menu button', 'All others');
  assert.equal(await bar(), `${own} open open chess.exe open brave.exe`);
  await clickText('.menu button', 'Brave');
  assert.equal(await bar(), `${own} open open chess.exe`);
  assert.deepEqual((await dock.page.eval('hostConfig.open')), { others: true, apps: [{ id: 'zoom.exe', name: 'Zoom', show: true }, { id: 'brave.exe', name: 'Brave', show: false }] });
});

test('the menu of the bar has fifteen entries, all of them on the screen', async () => {
  await menu();
  assert.deepEqual(await entries(), ['Add', 'Dividers', 'Open windows', 'Search…', 'Notes…', 'Docks', 'Desktop panels', 'Bar at the top', 'Looks', 'Style Studio…', 'Size', 'Hover effects', 'Animations', 'Position', 'Exit']);
  assert.ok(await dock.page.eval(`const l = document.querySelector('.menu-list'); return l.scrollHeight <= l.clientHeight + 1`));
});

test('with many of them everything shrinks to fit, and the largest size knows about them', async () => {
  const many = Array.from({ length: 14 }, (_, i) => program(`Program${String.fromCharCode(65 + i)}`, ['x']));
  await show(many);
  const [x, , width] = (await areas()).bar;
  assert.ok(x >= 0 && x + width <= 1300, `${x} ${width}`);
  await menu('Size');
  await clickText('.menu button', 'Huge');
  assert.match(await text('.toast'), /the most that fits/);
});

test('nothing of them is drawn outside the window, at both edges, with the mouse on them and without', async () => {
  const loud = [program('Brave', ['Tea', { title: 'News', calls: true }]), program('Zoom', [{ title: 'Meeting', front: true }])];
  for (const [edge, theme] of [['bottom', 'classic-red'], ['top', 'neon-hud']]) {
    await show(loud, { edge, theme, hoverScale: 1.5 });
    await staysInside(`at rest at the ${edge}`);
    const { x, y } = await centre('open brave.exe');
    await dock.page.move(x, y);
    await still();
    await staysInside(`under the mouse at the ${edge}`);
    await dock.page.leave();
    await still();
  }
});

test('they fold into the dock as it is: no own icon at all, or a divider at the end', async () => {
  await show([chess], { items: [] });
  assert.equal(await bar(), 'open chess.exe');
  await show([chess], { items: [app('Alpha'), { id: 'mine', kind: 'divider', name: '' }] });
  assert.equal(await bar(), 'alpha mine open chess.exe');
  assert.deepEqual((await items()).map((i) => i.id), ['alpha', 'mine']);
  await show([chess], { items: [folder('Tools', 'Hammer')], autoHide: true });
  assert.equal(await bar(), 'tools open open chess.exe');
});

test('Style Studio has the same choice', async () => {
  const { page } = dock;
  await page.go(`${address}studio.html?plain&open`);
  await page.eval(`while (document.querySelectorAll('[role=tab]').length < 2) await new Promise((r) => setTimeout(r, 20)); document.querySelectorAll('[role=tab]')[1].click(); return 1`);
  await wait(500);
  const list = () => page.eval(`[...[...document.querySelectorAll('.group')].find((g) => g.querySelector('h3')?.textContent === 'Open windows').querySelectorAll('.control > label')].map((l) => l.textContent)`);
  assert.deepEqual(await list(), ['Folders', 'Brave Browser', 'Visual Studio Code', 'Discord', 'Terminal', 'Notepad', 'Calculator', 'All others']);
  await page.eval(`[...document.querySelectorAll('.group')].find((g) => g.querySelector('h3')?.textContent === 'Open windows').querySelector('.switch, input, button').click(); return 1`);
  await wait(200);
  assert.deepEqual(await page.eval('hostConfig.open'), { others: false, apps: [{ id: 'explorer.exe', name: 'Folders', show: true }] });
  await page.go(`${address}?plain`);
  await page.eval('while (!document.querySelector(".tile")) await new Promise((r) => setTimeout(r, 20)); return 1');
});

test('nothing went wrong on the page', () => assert.deepEqual(dock.page.problems, []));
