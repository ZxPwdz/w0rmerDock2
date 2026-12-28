// The slim bar at the top of the screen: a button for each open window, and everything that can be done with it.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { done as counted, watch as countFrom } from './desk-setup.mjs';
import { wait } from './page.mjs';
import { address, app, folder } from './setup.mjs';
import { HEIGHT, programs, useTop, WIDTH } from './top-setup.mjs';

const top = useTop();
const { answer, areas, bar, buttons, calls, click, config, count, emit, forget, ids, menu, menuList, place, point, press, setUp, shows, staysInside, still, text } = top;

const LONG = 'How to make a cup of tea, step by step, with pictures and everything you need';
/** Two windows of Brave (11 is in front), Folders, and Notepad, which is minimised. */
const few = () => programs(['Brave', [{ title: LONG, front: true }, 'Weather']], ['Folders', ['Downloads']], ['Notepad', [{ title: 'List', away: true }]]);
const change = (open, id, to) => open.map((a) => ({ ...a, windows: a.windows.map((w) => (w.id === id ? { ...w, ...to } : w)) }));
const without = (open, ...gone) => open.map((a) => ({ ...a, windows: a.windows.filter((w) => !gone.includes(w.id)) })).filter((a) => a.windows.length);
const crowd = (count) => programs(...Array.from({ length: count }, (_, i) => [`Program${i}`, [LONG]]));
const colour = (selector, name) => top.page.eval(`getComputedStyle(document.querySelector('${selector}')).getPropertyValue('${name}').trim()`);

describe('what shows', () => {
  test('each window has a button, those of one program side by side', async () => {
    await setUp(few());
    assert.deepEqual((await buttons()).map((b) => [b.id, b.text]), [[11, LONG], [12, 'Weather'], [21, 'Downloads'], [31, 'List']]);
    const { bar: body } = await areas(), all = await buttons();
    assert.deepEqual(body, [6, 3, WIDTH - 12, 30]);
    assert.equal(all[0].width, 220);
    assert.ok(all[1].width < 110, 'a short title takes little room');
    all.slice(1).forEach((b, i) => assert.equal(b.x, all[i].x + all[i].width + 2));
  });

  test('programs that were switched off do not show, and without "All others" only those that were switched on', async () => {
    await setUp(few(), { apps: [{ id: 'folders.exe', name: 'Folders', show: false }] });
    assert.equal(await ids(), '11 12 31');
    await setUp(few(), { others: false, apps: [{ id: 'folders.exe', name: 'Folders', show: true }] });
    assert.equal(await ids(), '21');
    await setUp(few(), { others: false });
    assert.equal(await ids(), '');
    assert.equal(await text('.nothing'), 'Nothing is open');
  });

  test('windows come and go', async () => {
    await setUp(few());
    const { x } = await place(21);
    await emit('open', without(few(), 12));
    await still();
    assert.equal(await ids(), '11 21 31');
    assert.ok((await place(21)).x < x);
    await emit('open', [...few(), ...programs(['a', []], ['b', []], ['c', []], ['Mail', ['Inbox']])].filter((a) => a.windows.length));
    await still();
    assert.equal(await ids(), '11 12 21 31 41');
  });

  test('a title that becomes shorter pushes nobody about', async () => {
    await setUp(few());
    const at = (await place(31)).x;
    await emit('open', change(few(), 21, { title: 'Downloads, 24 things' }));
    await still();
    const wider = (await place(31)).x;
    assert.ok(wider > at);
    await emit('open', change(few(), 21, { title: 'D' }));
    await still();
    assert.equal((await place(31)).x, wider);
    assert.equal((await place(21)).text, 'D');
  });

  test('a window without a title goes by the name of its program', async () => {
    await setUp(programs(['Discord', ['']]));
    assert.equal((await place(11)).text, 'Discord');
  });

  test('with many windows the buttons share the room, in the end down to their icons', async () => {
    for (const [number, titles] of [[6, true], [20, true], [30, false], [50, false]]) {
      await setUp(crowd(number));
      const all = await buttons(), last = all.at(-1);
      assert.equal(all.length, number);
      assert.ok(Math.max(...all.map((b) => b.width)) - Math.min(...all.map((b) => b.width)) < 1);
      assert.ok(last.x + last.width <= WIDTH - 6 - 22, `${number} windows end at ${last.x + last.width}`);
      assert.equal((await count('.window span')) > 0, titles, `${number} windows`);
      await staysInside(`${number} windows`);
    }
  });

  test('it can be only as wide as needed, in the middle of the screen', async () => {
    await setUp(few(), { narrow: true });
    const { bar: [x, , width], rects } = await areas(), all = await buttons();
    assert.ok(Math.abs(x + width / 2 - WIDTH / 2) <= 1);
    assert.equal(width, Math.round(all.at(-1).x + all.at(-1).width + 22 - x));
    assert.ok(rects.length === 1 && rects[0][2] < width + 10);
    await staysInside('narrow');
    await emit('open', without(few(), 11, 12));
    await still();
    assert.ok((await areas()).bar[2] < width - 250);
    const frame = await top.page.eval(`const r = document.querySelector('.ground').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]`);
    assert.deepEqual(frame, (await areas()).bar, 'the frame has come along');
  });

  test('the one in use has a light below it, which goes along when another one comes to the front', async () => {
    await setUp(few());
    const lamp = () => top.page.eval(`const e = document.querySelector('.lamp'), r = e.getBoundingClientRect(); return { x: r.x, width: r.width, on: getComputedStyle(e).opacity === '1' }`);
    const under = async (id) => { const { x, width } = await place(id); return { x, width, on: true }; };
    assert.deepEqual(await lamp(), await under(11));
    await emit('open', change(change(few(), 11, { front: false }), 21, { front: true }));
    await still();
    assert.deepEqual(await lamp(), await under(21));
    await emit('open', change(few(), 11, { front: false }));
    await still();
    assert.equal((await lamp()).on, false);
  });

  test('minimised windows are dimmer', async () => {
    await setUp(few());
    const dim = (id) => top.page.eval(`Number(getComputedStyle(document.querySelector('.window[data-id="${id}"] img')).opacity)`);
    assert.deepEqual([await dim(21), await dim(31)], [1, 0.5]);
  });

  test('a window that calls pulses a few times and then stays lit, and only that without animations', async () => {
    const calling = change(few(), 21, { calls: true });
    const pulse = () => top.page.eval(`const s = getComputedStyle(document.querySelector('.window[data-calls] .show'), '::before'); return { name: s.animationName, times: s.animationIterationCount, lit: s.backgroundColor }`);
    await setUp(few());
    await emit('open', calling);
    const { name, times } = await pulse();
    assert.deepEqual([name, times], ['call', '9']);
    await setUp(calling, { animations: 0 });
    const still = await pulse();
    assert.equal(still.name, 'none');
    assert.notEqual(still.lit, 'rgba(0, 0, 0, 0)');
  });
});

describe('the mouse', () => {
  test('a click shows a window or puts it away, also at the very edge of the screen', async () => {
    await setUp(few());
    await click(21);
    await click(31, 'left', 0);
    assert.deepEqual(await calls('open.show'), [{ window: 21 }, { window: 31 }]);
  });

  test('the X under the mouse closes a window, and so does the middle button', async () => {
    await setUp(few());
    const seen = () => top.page.eval(`Number(getComputedStyle(document.querySelector('.window[data-id="21"] .close')).opacity)`);
    assert.equal(await seen(), 0);
    await point(21);
    await wait(200);
    assert.equal(await seen(), 1);
    await press('.window[data-id="21"] .close');
    await click(12, 'middle');
    assert.deepEqual(await calls('open.close'), [{ windows: [21] }, { windows: [12] }]);
    assert.deepEqual(await calls('open.show'), []);
  });

  test('throwing the mouse at the edge never closes anything, not even above the X', async () => {
    await setUp(few());
    const x = await top.page.eval(`const r = document.querySelector('.window[data-id="21"] .close').getBoundingClientRect(); return r.x + r.width / 2`);
    await top.page.click(x, 0);
    assert.deepEqual([await calls('open.show'), await calls('open.close')], [[{ window: 21 }], []]);
  });

  test('a button that is only an icon has no X, but the middle button works', async () => {
    await setUp(crowd(30));
    assert.equal(await count('.close'), 0);
    await click(31, 'middle');
    assert.deepEqual(await calls('open.close'), [{ windows: [31] }]);
  });

  test('says why a window could not be closed', async () => {
    await answer('open.close', 'Windows does not let the dock close Folders, because it runs as administrator.');
    await setUp(few());
    await click(21, 'middle');
    assert.match(await text('.toast'), /^Windows does not let the dock close Folders.* OK$/);
    await staysInside('a message');
    await press('.toast button', 'OK');
    assert.equal(await shows('.toast'), false);
  });

  test('a title that is cut off shows in full after a moment, and the next ones at once', async () => {
    const two = programs(['Brave', [LONG, `${LONG}, again`, 'Short']]);
    await setUp(two);
    const from = performance.now();
    await point(11);
    await wait(200);
    const early = await shows('.title');
    if (performance.now() - from < 400) assert.equal(early, false); // on a busy PC it may be due by now
    await wait(500);
    await still();
    assert.equal(await text('.title'), LONG);
    await staysInside('a title');
    await point(12);
    await wait(60);
    assert.equal(await text('.title:last-of-type'), `${LONG}, again`);
    await point(13);
    await wait(700);
    assert.equal(await shows('.title'), false, 'that one can be read anyway');
    await point(11);
    await top.page.leave();
    await wait(700);
    assert.equal(await shows('.title'), false);
  });

  test('an icon alone always tells its title', async () => {
    await setUp(crowd(40));
    await point(51);
    await wait(700);
    assert.equal(await text('.title'), LONG);
  });
});

describe('the menu of a window', () => {
  const menuOf = async (open, id, more) => { await setUp(open, more); await menu(id); return menuList(); };

  test('has everything that can be done with it', async () => {
    assert.equal(await menuOf(few(), 11), "Minimise | Open another | Keep on the dock | Don't show it here | - | Close | Close all its windows | - | This bar");
    await staysInside('the menu');
    assert.equal(await menuOf(few(), 31), "Bring to the front | Open another | Keep on the dock | Don't show it here | - | Close | - | This bar");
  });

  test('does it', async () => {
    await setUp(few());
    await menu(11, 'Minimise');
    await menu(12, 'Bring to the front');
    await menu(12, 'Open another');
    await menu(12, 'Close');
    await menu(12, 'Close all its windows');
    assert.deepEqual([await calls('open.show'), await calls('open.another'), await calls('open.close')], [[{ window: 11 }, { window: 12 }], [{ app: 'brave.exe' }], [{ windows: [12] }, { windows: [11, 12] }]]);
    assert.equal(await shows('.menu'), false);
  });

  test('puts an icon for it on the dock, which can be taken back', async () => {
    await setUp(few(), { items: [app('Mail')] });
    await answer('open.keep', app('Brave'));
    await menu(11, 'Keep on the dock');
    assert.deepEqual(await calls('open.keep'), [{ app: 'brave.exe' }]);
    assert.deepEqual((await config()).items.map((i) => i.id), ['mail', 'brave']);
    assert.match(await text('.toast'), /^Added Brave to the dock/);
    await press('.toast button', 'Undo');
    assert.deepEqual((await config()).items.map((i) => i.id), ['mail']);
  });

  test('does not offer that if there is an icon on the dock already, except in a folder', async () => {
    const open = programs(['Brave', ['Tea'], ['mail']]);
    assert.doesNotMatch(await menuOf(open, 11, { items: [app('Mail')] }), /Keep on the dock/);
    assert.match(await menuOf(open, 11, { items: [folder('Tools', 'Mail')] }), /Keep on the dock/);
  });

  test('takes the program off the bar, and puts it back', async () => {
    await setUp(few());
    await menu(12, "Don't show it here");
    assert.equal(await ids(), '21 31');
    assert.deepEqual((await bar()).apps, [{ id: 'brave.exe', name: 'Brave', show: false }]);
    assert.deepEqual((await config()).open, { apps: [], others: false }, 'the dock has its own choice');
    await press('.toast button', 'Undo');
    assert.equal(await ids(), '11 12 21 31');
    assert.deepEqual((await bar()).apps, []);
  });

  test('leads to the menu of the bar, since a full one has hardly a free spot, and back', async () => {
    await setUp(few());
    await menu(11, 'This bar', 'Look');
    assert.equal(await text('.menu-back'), 'Look');
    await press('.menu-back');
    assert.equal(await text('.menu-back'), 'This bar');
    await press('.menu-back');
    assert.match(await menuList(), /^Minimise/);
  });
});

describe('the menu of the bar', () => {
  test('is in front while it is open, and closes with a click elsewhere or Esc', async () => {
    await setUp(few());
    await menu();
    assert.equal(await menuList(), 'Look | Open windows | Only as wide as needed | Hide until needed | - | Switch it off');
    assert.deepEqual(await calls('dock.raise'), [{ on: true }]);
    await emit('dismiss', 'click');
    await still();
    assert.equal(await shows('.menu'), false);
    assert.deepEqual(await calls('dock.raise'), [{ on: true }, { on: false }]);
    await menu();
    await top.page.key('Escape', 'Escape', 27);
    await still();
    assert.equal(await shows('.menu'), false);
    await menu(21);
    await top.page.click(1580, 18);
    await still();
    assert.equal(await shows('.menu'), false);
  });

  test('tries looks on under the mouse and takes one with a click, whatever the dock has', async () => {
    const matrix = await top.page.eval(`hostThemes.find((t) => t.id === 'matrix-terminal').accent`);
    await setUp(few());
    await menu(null, 'Look');
    assert.match(await menuList(), /^\+As the dock \| # CurseX \| CurseX \/\/ Neon HUD .*\| # Special styles \| ShadeGPT \| Neon HUD/);
    const over = (name) => top.page.eval(`const e = [...document.querySelectorAll('.menu-list button')].find((e) => e.textContent === '${name}'); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + 40, y: r.y + 12 }`);
    const at = await over('Matrix Terminal');
    await top.page.move(at.x, at.y);
    await still();
    assert.equal(await colour('.top', '--accent'), matrix);
    assert.equal((await bar()).theme, '');
    await top.page.move(200, 18);
    await still();
    assert.equal(await colour('.top', '--accent'), '#ff0000');
    await press('.menu button', 'Matrix Terminal');
    assert.deepEqual([(await bar()).theme, (await config()).theme], ['matrix-terminal', 'classic-red']);
    assert.equal(await colour('.top', '--accent'), matrix);
    await emit('config', { theme: 'aurora' });
    await still();
    assert.equal(await colour('.top', '--accent'), matrix);
    await menu(null, 'Look', 'As the dock');
    assert.equal(await colour('.top', '--accent'), await top.page.eval(`hostThemes.find((t) => t.id === 'aurora').accent`));
  });

  test('has a tick for each program, those that are not open included', async () => {
    await setUp(few(), { apps: [{ id: 'zoom.exe', name: 'Zoom', show: true }, { id: 'folders.exe', name: 'Folders', show: false }] });
    await menu(null, 'Open windows');
    assert.equal(await menuList(), '+Brave | Folders | +Notepad | # Not open right now | +Zoom | - | +All others');
    await press('.menu button', 'Brave');
    await press('.menu button', 'Folders');
    assert.equal(await menuList(), 'Brave | +Folders | +Notepad | # Not open right now | +Zoom | - | +All others');
    assert.equal(await ids(), '21 31');
    await press('.menu button', 'All others');
    assert.equal(await ids(), '21');
    assert.equal((await bar()).others, false);
  });

  test('makes it narrow, lets it hide and switches it off', async () => {
    await setUp(few());
    await menu(null, 'Only as wide as needed');
    assert.ok((await areas()).bar[2] < WIDTH / 2);
    await menu(null, 'Only as wide as needed');
    assert.equal((await areas()).bar[2], WIDTH - 12);
    await menu(null, 'Hide until needed');
    assert.equal((await bar()).autoHide, true);
    await menu(null, 'Switch it off');
    assert.equal((await bar()).on, false);
  });
});

describe('hiding until it is needed', () => {
  const line = [640, 0, 320, 10];
  const hide = async () => { await setUp(few(), { autoHide: true }); await wait(3100); await still(); };

  test('it slides away and leaves a line in the middle, so that the corners of other windows stay free', async () => {
    await hide();
    assert.deepEqual(await areas(), { rects: [line], bar: line });
    assert.deepEqual((await calls('dock.away')).at(-1), { on: true });
    assert.equal(await top.page.eval(`getComputedStyle(document.querySelector('.bar')).visibility`), 'hidden');
    await staysInside('the line');
  });

  test('resting the mouse on the line calls it back, and it goes again when the mouse has left', async () => {
    await hide();
    await top.page.move(800, 2);
    await wait(500);
    assert.deepEqual((await areas()).bar, [6, 3, WIDTH - 12, 30]);
    assert.deepEqual((await calls('dock.away')).at(-1), { on: false });
    await top.page.leave();
    await wait(1300);
    assert.deepEqual((await areas()).bar, line);
  });

  test('it stays while its menu is open', async () => {
    await hide();
    await top.page.move(800, 2);
    await wait(500);
    await menu(11);
    await top.page.leave();
    await wait(1300);
    assert.deepEqual((await areas()).bar, [6, 3, WIDTH - 12, 30]);
    await emit('dismiss', 'click');
    await wait(1600);
    assert.deepEqual((await areas()).bar, line);
  });
});

describe('light on the PC', () => {
  const nothing = { frames: 0, drawn: 0, changes: 0, calls: 0 };

  test('nothing happens while nothing changes, even if a window has called', async () => {
    await setUp(change(few(), 21, { calls: true }));
    await wait(6000);
    assert.equal(await top.page.eval(`document.getAnimations().filter((a) => a.playState === 'running').length`), 0);
    await countFrom(top.page);
    await wait(2000);
    assert.deepEqual(await counted(top.page), nothing);
  });

  test('windows that come, go and change do not paint the frame again', async () => {
    await setUp(few());
    await countFrom(top.page);
    await emit('open', without(change(few(), 12, { front: true }), 21));
    await still();
    assert.equal((await counted(top.page)).drawn, 0);
    await emit('config', { theme: 'neon-hud' });
    await still();
    assert.ok((await counted(top.page)).drawn > 0);
  });

  test('while nobody can see it nothing is drawn, and afterwards it is right again', async () => {
    await setUp(few());
    await emit('state', { paused: true });
    await countFrom(top.page);
    await emit('open', without(few(), 11));
    await wait(400);
    assert.deepEqual(await counted(top.page), nothing);
    await emit('state', { paused: false });
    await still();
    assert.equal(await ids(), '12 21 31');
  });
});

describe('its look', () => {
  const light = { id: 'mine', name: 'Mine', accent: '#2f6fed', fillTop: '#fbfbfd', fillBottom: '#e4e7ee', frame: 0, radius: 14, glow: 12, shadow: 0.5, textColor: '#20242c' };

  for (const theme of ['classic-red', 'liquid-glass', 'neon-hud-overdrive', 'aurora', 'retro-crt', 'titanium', 'cursex-crimson', 'mine']) {
    test(`${theme} stays in the strip that other windows keep free`, async () => {
      await top.page.eval(`emitHost('themes', [...hostThemes, ${JSON.stringify(light)}]); return 1`);
      await setUp(change(few(), 21, { calls: true }), { theme });
      await wait(300); // until the look before has given its room back
      const { rects } = await areas();
      assert.ok(rects.length === 1 && rects[0][1] === 0 && rects[0][3] <= 36, JSON.stringify(rects));
      await staysInside(theme);
      await setUp(few(), { theme, narrow: true });
      await wait(300);
      await staysInside(`${theme}, narrow`);
    });
  }

  test('the light of a look keeps its room until the next look is painted', async () => {
    await setUp(few(), { theme: 'aurora' });
    const { rects: before } = await areas();
    await top.page.eval(`const real = requestAnimationFrame; // the painter in frames.ts has to wait, as if the graphics card were busy
      window.requestAnimationFrame = (f) => (f.name === 'work' ? (window.goOn = () => { window.requestAnimationFrame = real; real(f); }, 1) : real(f));
      return 1`);
    await emit('config', { theme: 'titanium' });
    await wait(500);
    assert.deepEqual((await areas()).rects, before);
    await staysInside('aurora, while titanium is being prepared');
    await top.page.eval('goOn(); return 1');
    await still();
    await top.page.eval(`for (const end = performance.now() + 5000; areas.rects[0][0] <= ${before[0][0]} && performance.now() < end;) await new Promise(requestAnimationFrame); return 1`);
    assert.ok((await areas()).rects[0][0] > before[0][0], 'titanium has no glow and needs less');
    await staysInside('titanium');
  });

  test('what is written on it is dark on a bright look and on glass over a bright wallpaper', async () => {
    const paper = (colour) => top.page.eval(`
      const c = new OffscreenCanvas(${WIDTH}, ${HEIGHT}), x = c.getContext('2d');
      x.fillStyle = '${colour}'; x.fillRect(0, 0, ${WIDTH}, ${HEIGHT});
      const url = URL.createObjectURL(await c.convertToBlob());
      hostAnswers['wallpaper.get'] = () => url;
      emitHost('wallpaper', url);
      return 1`);
    await top.page.eval(`emitHost('themes', [...hostThemes, ${JSON.stringify(light)}]); return 1`);
    await setUp(few(), { theme: 'mine' });
    assert.equal(await shows('.bar[data-bright]'), true);
    await setUp(few());
    assert.equal(await shows('.bar[data-bright]'), false);
    await setUp(few(), { theme: 'liquid-glass' });
    for (const [colour, dark] of [['#101820', false], ['#f4efe6', true], ['#20303c', false]]) {
      await paper(colour);
      await wait(300);
      await still();
      assert.equal(await shows('.bar[data-bright]'), dark, colour);
    }
  });

  test('a PC that can not draw the frame gets a plain one', async () => {
    const source = `OffscreenCanvas.prototype.getContext = ((real) => function (kind, ...a) { return kind === 'webgl2' ? null : real.call(this, kind, ...a); })(OffscreenCanvas.prototype.getContext)`;
    const { identifier } = await top.page.send('Page.addScriptToEvaluateOnNewDocument', { source }); // before the first frame is painted
    await top.page.go(`${address}top.html?plain`);
    await top.page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    await top.page.eval(`while (!window.hostNotes || !document.querySelector('.top')) await new Promise((r) => setTimeout(r, 20)); return 1`);
    await setUp(few(), { theme: 'aurora', narrow: true });
    await wait(1700);
    await still();
    assert.ok(await shows('.ground .surface-plain'));
    assert.equal(await count('.ground canvas:not([hidden])'), 0);
    await staysInside('plain');
  });
});

describe('from elsewhere', () => {
  test("the dock's menu switches it on and chooses everything about it, without closing", async () => {
    await setUp(few(), { on: false });
    const dock = await top.browser.open(`${address}?plain`);
    await dock.size(WIDTH, 680);
    await dock.eval(`while (!document.querySelector('.tile') || !window.areas?.bar) await new Promise((r) => setTimeout(r, 20)); hostAnswers['open.list'] = () => ${JSON.stringify(few())}; return 1`);
    await wait(700);
    const [x, y, , height] = (await dock.eval('areas')).bar;
    await dock.click(x + 6, y + height / 2, 'right');
    const choose = async (name) => {
      await wait(250);
      const at = await dock.eval(`const e = [...document.querySelectorAll('.menu button')].find((e) => (e.querySelector('span:not(.swatch)') ?? e).textContent === '${name}'); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }`);
      assert.ok(at, `There is no "${name}"`);
      await dock.click(at.x, at.y);
      await wait(120);
    };
    const now = () => dock.eval('hostConfig.top');
    for (const name of ['Bar at the top', 'Show it', 'Only as wide as needed', 'Look', 'Aurora', 'Bar at the top', 'Look', 'Neon HUD']) {
      if (name === 'Bar at the top' && (await dock.eval(`document.querySelector('.menu-back')?.textContent`)) === 'Look') { await dock.eval(`document.querySelector('.menu-back').click(); return 1`); continue; }
      await choose(name);
    }
    assert.deepEqual(await now(), { on: true, theme: 'neon-hud', autoHide: false, narrow: true, apps: [], others: true });
    await dock.eval(`document.querySelector('.menu-back').click(); return 1`);
    await choose('Open windows');
    await choose('Folders');
    assert.deepEqual((await now()).apps, [{ id: 'folders.exe', name: 'Folders', show: false }]);
    await top.page.send('Page.bringToFront');
    await still();
    assert.equal(await ids(), '11 12 31', 'the bar has heard of it');
    assert.deepEqual(dock.problems, []);
    dock.close();
  });

  test('Style Studio has a card for it, with the same choices', async () => {
    const studio = await top.browser.open(`${address}studio.html?plain`);
    await studio.size(1080, 760);
    await studio.eval(`while (!document.querySelector('.tabs button')) await new Promise((r) => setTimeout(r, 20)); hostAnswers['open.list'] = () => ${JSON.stringify(few())}; document.querySelectorAll('.tabs button')[1].click(); return 1`);
    await wait(300);
    const set = async (label, value) => {
      await studio.eval(`
        const e = [...document.querySelectorAll('.control > label')].filter((l) => l.closest('.group').querySelector('h3').textContent === 'Bar at the top of the screen').find((l) => l.textContent.startsWith(${JSON.stringify(label)}));
        const field = document.getElementById(e.htmlFor);
        if (field.type === 'checkbox') field.click();
        else { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(field, ${JSON.stringify(value ?? '')}); field.dispatchEvent(new Event('change', { bubbles: true })); }
        return 1`);
      await wait(120);
    };
    await set('Show it');
    await set('Look', 'aurora');
    await set('Only as wide as needed');
    await set('Hide until needed');
    await set('Brave');
    await set('All others');
    assert.deepEqual(await studio.eval('hostConfig.top'), { on: true, theme: 'aurora', autoHide: true, narrow: true, apps: [{ id: 'brave.exe', name: 'Brave', show: false }], others: false });
    assert.deepEqual(studio.problems, []);
    studio.close();
  });
});

test('nothing went wrong behind the scenes', () => assert.deepEqual(top.page.problems, []));
