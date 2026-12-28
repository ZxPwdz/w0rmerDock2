// The panels on the desktop: what they show, and everything that can be done to them with the mouse.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ALT, CTRL, done as counted, HEIGHT, panel, reading, useDesk, watch as countFrom, WIDTH } from './desk-setup.mjs';
import { wait } from './page.mjs';
import { address } from './setup.mjs';

const desk = useDesk();
const { areas, calls, click, count, drag, emit, forget, hold, menu, note, place, pull, saved, says, setUp, shows, staysInside, still, text, texts, wheel } = desk;

const every = (x = 20, more = {}) => [
  panel('clock', x, 20, more), panel('system', x, 260, more), panel('network', x, 640, more),
  panel('drives', x + 440, 20, more), panel('calendar', x + 440, 260, more), panel('note', x + 440, 700, { note: 'List.md', ...more }),
];
const list = '- [ ] Milk\n- [x] Bread\n- [ ] Cheese\n';
const spot = async (id) => { const { x, y } = await place(id); return [x, y]; };
const spots = async () => (await saved()).map((p) => [p.id, p.x, p.y]);

describe('what they show', () => {
  test('the clock shows the time, the weekday and the date', async () => {
    await setUp([panel('clock', 20, 20)]);
    const [shown, now] = await desk.page.eval(`const now = new Date();
      return [document.querySelector('time').innerText.replace(/\\s+/g, ''), [now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), now.toLocaleDateString('en', { weekday: 'long' }), now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })]]`);
    assert.equal(shown, now[0]);
    assert.equal(await text('.clock p'), `${now[1]} ${now[2]}`);
  });

  test('the clock goes by how Windows writes the time', async () => {
    await setUp([panel('clock', 20, 20)]);
    await emit('state', { hours24: false });
    const [shown, now] = await desk.page.eval(`return [document.querySelector('time').innerText.replace(/\\s+/g, ''), new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\\s+/g, '')]`);
    assert.equal(shown, now);
  });

  test('the time fills the width in every font, and nothing hangs out of the frame on the longest date', async () => {
    await desk.page.eval(`Date.prototype.toLocaleDateString = (_, { weekday }) => (weekday ? 'Wednesday' : '30 September'); return 1`);
    for (const theme of ['classic-red', 'neon-hud', 'matrix-terminal']) {
      for (const hours24 of [true, false]) {
        await setUp([panel('clock', 20, 20)], { theme });
        await emit('state', { hours24 });
        await still();
        assert.equal(await text('.clock p'), 'Wednesday 30 September');
        const at = await desk.page.eval(`const rect = (s) => document.querySelector(s).getBoundingClientRect(), box = rect('.desk-panel'), time = rect('time'), day = rect('.clock b'), date = rect('.clock p span');
          return { left: time.left - box.left, right: box.right - time.right, end: box.right - date.right, between: date.left - day.right, bottom: box.bottom - rect('.clock p').bottom }`);
        assert.ok([at.left, at.right, at.end].every((n) => Math.abs(n - 18) < 1.5) && at.between > 20 && at.bottom >= 16, `${theme}, ${hours24 ? 24 : 12} hours: ${JSON.stringify(at)}`);
      }
    }
  });

  test('the system panel follows the readings', async () => {
    await setUp([panel('system', 20, 20)]);
    assert.equal(await count('.meter'), 3);
    await emit('system', reading());
    assert.deepEqual(await texts('.meter > div'), ['12% Processor', '34% Graphics', '48% Memory, 15 GB']);
    const drawn = () => desk.page.eval(`document.querySelector('[data-measure="cpu"] .line').getAttribute('d')`);
    const first = await drawn();
    await emit('system', reading({ cpu: 80 }));
    assert.equal(await text('.meter b'), '80');
    assert.notEqual(await drawn(), first);
  });

  test('a PC that does not report its graphics gets a panel without them', async () => {
    await setUp([panel('system', 20, 20)]);
    const { height } = await place('system');
    for (const gpu of [null, undefined]) {
      await emit('system', reading({ gpu }));
      await still();
      assert.deepEqual(await texts('.meter span'), ['Processor', 'Memory, 15 GB']);
      assert.equal((await place('system')).height, height - 64);
    }
  });

  test('the network panel shows both directions with fitting units', async () => {
    await setUp([panel('network', 20, 20)]);
    await emit('system', reading());
    assert.deepEqual(await texts('.meter > div'), ['2.5MB/s Download', '3KB/s Upload']);
  });

  test('the drives panel is as tall as there are drives, and marks one that is nearly full', async () => {
    await setUp([panel('drives', 20, 20)]);
    await emit('system', reading());
    await still();
    assert.deepEqual(await texts('.drive'), ['C: System 120 GB free of 480 GB', 'D: Games 40 GB free of 930 GB']);
    assert.deepEqual(await desk.page.eval(`[...document.querySelectorAll('.drive')].map((d) => [d.querySelector('i > i').style.width, 'scarce' in d.dataset])`), [['75%', false], ['95.6989%', true]]);
    const { height } = await place('drives');
    await emit('system', reading({ drives: [...reading().drives, { name: 'E:', label: '', free: 1, total: 2 }] }));
    await still();
    assert.equal((await place('drives')).height, height + 44);
    await emit('system', reading({ drives: undefined })); // sent only now and then
    assert.equal(await count('.drive'), 3);
  });

  test('the calendar leafs through the months, and its title goes back to today', async () => {
    await setUp([panel('calendar', 20, 20)]);
    const month = (off) => desk.page.eval(`const n = new Date(); return new Date(n.getFullYear(), n.getMonth() + ${off}, 1).toLocaleDateString('en', { month: 'long', year: 'numeric' })`);
    assert.equal(await text('.desk-title'), await month(0));
    assert.equal(await count('.month span'), 42);
    assert.equal(await text('[data-today]'), await desk.page.eval('String(new Date().getDate())'));
    await click('.arrow[aria-label="The month after"]');
    await click('.arrow[aria-label="The month after"]');
    assert.equal(await text('.desk-title'), await month(2));
    assert.equal(await count('[data-today]'), 0);
    await click('.desk-title');
    assert.equal(await text('.desk-title'), await month(0));
    await click('.arrow[aria-label="The month before"]');
    assert.equal(await text('.desk-title'), await month(-1));
  });

  test('panels of a newer version are left alone', async () => {
    const later = panel('weather', 20, 20);
    await setUp([later, panel('clock', 400, 300)]);
    assert.equal(await count('.desk-panel'), 1);
    await drag('clock', 60, 40);
    assert.deepEqual(await saved(), [later, panel('clock', 460, 340)]);
  });
});

describe('moving them', () => {
  test('a panel goes where it is dragged, and then lies in front', async () => {
    await setUp([panel('clock', 400, 300), panel('network', 900, 500)]);
    await drag('clock', 137, 91);
    assert.deepEqual(await spots(), [['network', 900, 500], ['clock', 537, 391]]);
    assert.deepEqual(await spot('clock'), [537, 391]);
    assert.ok(await desk.page.eval(`Number(getComputedStyle(document.querySelector('[data-id="clock"]')).zIndex) > Number(getComputedStyle(document.querySelector('[data-id="network"]')).zIndex)`));
  });

  test('it is drawn to the margin and the middle of the screen, unless Alt is held', async () => {
    await setUp([panel('clock', 1200, 300)]);
    await drag('clock', 98, 0); // to 1298, and 1304 is the margin
    assert.deepEqual(await spot('clock'), [WIDTH - 20 - 276, 300]);
    await drag('clock', -636, 0); // to 668, and 662 is the middle
    assert.deepEqual(await spot('clock'), [(WIDTH - 276) / 2, 300]);
    await drag('clock', 6, 5, { modifiers: ALT });
    assert.deepEqual(await spot('clock'), [668, 305]);
  });

  test('it is drawn next to another panel, and a line shows it', async () => {
    await setUp([panel('network', 500, 300), panel('clock', 900, 600)]);
    const at = await pull(await hold('clock'), { x: -106, y: -297 }); // to 794, 303; 788 is next to it, 300 in line with it
    assert.deepEqual(await spot('clock'), [788, 300]);
    assert.deepEqual(await desk.page.eval(`[...document.querySelectorAll('.snap')].map((s) => [s.hidden, s.dataset.upright !== undefined, s.getBoundingClientRect().x, s.getBoundingClientRect().y])`), [[false, true, 788, 0], [false, false, 0, 300]]);
    await desk.mouse('mouseReleased', at.x, at.y, { button: 'left', clickCount: 1 });
    await still();
    assert.deepEqual(await spots(), [['network', 500, 300], ['clock', 788, 300]]);
    assert.equal(await count('.snap'), 0);
  });

  test('it never leaves the screen', async () => {
    await setUp([panel('clock', 400, 300)]);
    await drag('clock', 1185, 685);
    const { x, y, width, height } = await place('clock');
    assert.deepEqual([x + width, y + height], [WIDTH, HEIGHT]);
    await drag('clock', -1580, -980, { at: { x: WIDTH - 10, y: HEIGHT - 10 } });
    assert.deepEqual(await spots(), [['clock', 0, 0]]);
  });

  test('a press that hardly moves is a click, and a drag is none', async () => {
    await setUp([panel('calendar', 400, 300)]);
    const title = await text('.desk-title'), arrow = await desk.page.eval(`const r = document.querySelector('.arrow').getBoundingClientRect(); return { x: r.x + 11, y: r.y + 11 }`);
    await drag('calendar', 60, 40, { at: arrow });
    assert.deepEqual(await spots(), [['calendar', 460, 340]]);
    assert.equal(await text('.desk-title'), title);
    await drag('calendar', 3, 2, { at: { x: arrow.x + 60, y: arrow.y + 40 } });
    assert.deepEqual(await spots(), [['calendar', 460, 340]]);
    assert.notEqual(await text('.desk-title'), title);
  });

  test('Esc, or a click elsewhere in Windows, puts it back', async () => {
    await setUp([panel('clock', 400, 300)]);
    for (const stop of [() => desk.page.key('Escape', 'Escape', 27), () => emit('dismiss', 'key')]) {
      const at = await pull(await hold('clock'), { x: 200, y: 100 });
      assert.deepEqual(await spot('clock'), [600, 400]);
      await stop();
      await still();
      assert.deepEqual(await spot('clock'), [400, 300]);
      await desk.mouse('mouseReleased', at.x, at.y, { button: 'left', clickCount: 1 });
      assert.deepEqual(await spots(), [['clock', 400, 300]]);
    }
    assert.deepEqual(await calls('config.save'), []);
  });

  test('while it is dragged the whole window can be drawn on, and afterwards only the panels', async () => {
    await setUp([panel('clock', 400, 300)]);
    const before = await areas(), at = await pull(await hold('clock'), { x: 50, y: 50 });
    assert.ok((await areas()).rects.some((r) => r.join() === [0, 0, WIDTH, HEIGHT].join()));
    assert.deepEqual((await areas()).panels, before.panels);
    await desk.mouse('mouseReleased', at.x, at.y, { button: 'left', clickCount: 1 });
    await still();
    assert.deepEqual(await areas(), { rects: before.rects.map(([x, y, w, h]) => [x + 50, y + 50, w, h]), panels: [[450, 350, 276, 146]] });
  });

  test('on a smaller screen all of them stay in sight, and none of them forgets its place', async () => {
    const panels = [panel('clock', 1304, 20), panel('network', 20, 804)];
    await setUp(panels);
    await desk.page.size(1000, 700);
    await still();
    assert.deepEqual([await spot('clock'), await spot('network')], [[724, 20], [20, 524]]);
    assert.deepEqual((await areas()).panels, [[724, 20, 276, 146], [20, 524, 276, 176]]);
    assert.deepEqual(await saved(), panels);
    await desk.page.size(WIDTH, HEIGHT);
    await still();
    assert.deepEqual([await spot('clock'), await spot('network')], [[1304, 20], [20, 804]]);
    assert.deepEqual(await calls('config.save'), []);
  });
});

describe('size', () => {
  test('Ctrl and the wheel make a panel larger and smaller', async () => {
    await setUp([panel('clock', 400, 300)]);
    await wheel('clock', -100, CTRL);
    assert.deepEqual((await saved())[0].size, 1.05);
    assert.equal(await text('.toast'), 'Size 105 %');
    assert.deepEqual(await place('clock'), { x: 400, y: 300, width: 290, height: 153 });
    await wheel('clock', 100, CTRL);
    await wheel('clock', 100, CTRL);
    assert.deepEqual((await saved())[0].size, 0.95);
    await wheel('clock', 100);
    assert.deepEqual((await saved())[0].size, 0.95, 'without Ctrl');
  });

  test('it ends at 60 and 200 per cent and grows away from the edge of the screen', async () => {
    await setUp([panel('clock', 1304, 834)]);
    await menu('clock', 'Size', 'Huge');
    let at = await place('clock');
    assert.deepEqual([(await saved())[0].size, at.x + at.width, at.y + at.height], [1.6, 1580, 980]);
    await emit('dismiss', 'click');
    for (let i = 0; i < 12; i++) await wheel('clock', -100, CTRL);
    assert.equal((await saved())[0].size, 2);
    for (let i = 0; i < 32; i++) await wheel('clock', 100, CTRL);
    at = await place('clock');
    assert.deepEqual([(await saved())[0].size, at.width], [0.6, 166]);
  });

  test('its menu stays open to try sizes, and ticks the one it has', async () => {
    await setUp([panel('clock', 400, 300)]);
    await menu('clock', 'Size', 'Large');
    assert.equal((await saved())[0].size, 1.25);
    assert.equal(await desk.page.eval(`document.querySelector('.menu button:has(.mark + *, kbd + .mark)')?.innerText.split('\\n')[0]`), 'Large');
    await click('.menu button', 'Tiny');
    assert.equal((await saved())[0].size, 0.6);
  });
});

describe('their menu', () => {
  test('the program is told where it is, and that it has closed', async () => {
    await setUp([panel('clock', 400, 300)]);
    assert.deepEqual(await calls('desk.menu'), []);
    await menu('clock');
    const [x, y, width, height] = (await calls('desk.menu')).at(-1).at;
    assert.deepEqual([x, y, width, height], await desk.page.eval(`const r = document.querySelector('.menu').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]`));
    assert.ok((await areas()).rects.some((r) => r[0] < x && r[1] < y && r[0] + r[2] > x + width && r[1] + r[3] > y + height), 'the menu with its shadow is part of the window');
    await emit('dismiss', 'click');
    await still();
    assert.equal(await shows('.menu'), false);
    assert.deepEqual((await calls('desk.menu')).at(-1), { at: null });
    assert.equal((await areas()).rects.length, 1);
  });

  test('a press elsewhere on the desktop panels and Esc close it', async () => {
    await setUp([panel('clock', 400, 300), panel('network', 900, 300)]);
    await menu('clock');
    await desk.page.click(910, 310);
    await still();
    assert.equal(await shows('.menu'), false);
    await menu('clock');
    await desk.page.key('Escape', 'Escape', 27);
    await still();
    assert.equal(await shows('.menu'), false);
  });

  test('without a frame a panel is only what it shows', async () => {
    await setUp([panel('clock', 400, 300)]);
    assert.ok(await shows('.desk-panel canvas'));
    await menu('clock', 'Without a frame');
    assert.deepEqual([(await saved())[0].bare, await shows('.desk-panel canvas')], [true, false]);
    assert.deepEqual(await areas(), { rects: [[400, 300, 276, 146]], panels: [[400, 300, 276, 146]] });
    await menu('clock', 'Without a frame');
    assert.deepEqual([(await saved())[0].bare ?? false, await shows('.desk-panel canvas')], [false, true]);
  });

  test('locked in place, neither the mouse nor the wheel moves anything, but clicks still work', async () => {
    await setUp([panel('calendar', 400, 300)]);
    const title = await text('.desk-title');
    await menu('calendar', 'Lock all in place');
    assert.equal(await desk.page.eval('hostConfig.deskLocked'), true);
    await drag('calendar', 100, 100);
    await wheel('calendar', -100, CTRL);
    assert.deepEqual(await saved(), [panel('calendar', 400, 300)]);
    await click('.arrow');
    assert.notEqual(await text('.desk-title'), title);
    await menu('calendar', 'Lock all in place');
    await drag('calendar', 100, 100);
    assert.deepEqual(await spots(), [['calendar', 500, 400]]);
  });

  test('a removed panel comes back with Undo, exactly where it was', async () => {
    const panels = [panel('clock', 400, 300, { size: 1.2, bare: true }), panel('network', 900, 300), panel('drives', 900, 600)];
    await setUp(panels);
    await menu('clock', 'Remove');
    assert.deepEqual((await saved()).map((p) => p.id), ['network', 'drives']);
    assert.equal(await text('.toast span'), 'Removed the clock panel');
    await click('.toast button', 'Undo');
    assert.deepEqual(await saved(), panels);
    assert.deepEqual(await place('clock'), { x: 400, y: 300, width: 331, height: 175 });
  });

  test('Undo after removing the last panel', async () => {
    await setUp([panel('clock', 400, 300)]);
    await menu('clock', 'Remove');
    assert.deepEqual((await areas()).panels, []);
    assert.equal((await areas()).rects.length, 1, 'the message still needs the window');
    await click('.toast button', 'Undo');
    assert.deepEqual(await saved(), [panel('clock', 400, 300)]);
    assert.equal(await shows('.toast'), false);
  });

  test('the Task Manager is a click away from what it knows more about, and says so if it can not be opened', async () => {
    await setUp([panel('system', 400, 300)]);
    await desk.page.eval(`hostAnswers['app.taskManager'] = () => 'The Task Manager could not be opened.'; return 1`);
    await menu('system', 'Open the Task Manager');
    assert.equal((await calls('app.taskManager')).length, 1);
    assert.equal(await text('.toast span'), 'The Task Manager could not be opened.');
  });
});

describe('a note', () => {
  const notes = { 'List.md': list };

  test('is shown formatted, and its title opens it', async () => {
    await setUp([panel('note', 400, 300, { note: 'Plans/Trip.md' })], { notes: { 'Plans/Trip.md': '# Trip\n\nPack **light**.\n\n<b>no HTML</b>\n' } });
    assert.equal(await text('.desk-title'), 'Trip');
    assert.equal(await desk.page.eval(`document.querySelector('.md').innerHTML.trim()`), '<p>Pack <strong>light</strong>.</p>\n<p><span class="raw">&lt;b&gt;</span>no HTML<span class="raw">&lt;/b&gt;</span></p>', 'without the heading that says the title once more');
    await click('.desk-title');
    assert.deepEqual(await calls('notes.open'), [{ id: 'Plans/Trip.md' }]);
  });

  test('has its boxes ticked right there', async () => {
    await setUp([panel('note', 400, 300, { note: 'List.md' })], { notes: { 'List.md': `---\ntags: home\n---\n${list}` } });
    const boxes = () => desk.page.eval(`[...document.querySelectorAll('.box')].map((b) => b.parentElement.dataset.checked)`);
    assert.deepEqual(await boxes(), ['false', 'true', 'false']);
    // Two in quick succession, the second one before the first is saved.
    await desk.page.eval(`document.querySelectorAll('.box')[2].click(); document.querySelectorAll('.box')[1].click(); return 1`);
    await still();
    assert.deepEqual(await boxes(), ['false', 'false', 'true']);
    assert.equal(await note('List.md'), '---\ntags: home\n---\n- [ ] Milk\n- [ ] Bread\n- [x] Cheese\n');
    assert.equal(await desk.page.eval('hostNotes.files.size'), 1, 'no other version of it');
  });

  test('says so if a tick could not be saved, and takes it back', async () => {
    await setUp([panel('note', 400, 300, { note: 'List.md' })], { notes });
    await desk.page.eval(`hostAnswers['notes.write'] = () => Promise.reject(new Error('The disk is full.')); return 1`);
    await click('.box');
    assert.equal(await text('.toast span'), 'The disk is full.');
    assert.equal(await desk.page.eval(`document.querySelector('.tasks li').dataset.checked`), 'false');
    assert.equal(await note('List.md'), list);
  });

  test('follows what is written elsewhere, and how tall it is follows the text', async () => {
    await setUp([panel('note', 400, 300, { note: 'List.md' })], { notes });
    const { height } = await place('note');
    await desk.page.eval(`hostNotes.outside('List.md', ${JSON.stringify(list + '- [ ] Apples\n- [ ] Pears\n')}); return 1`);
    await still();
    assert.equal(await count('.box'), 5);
    assert.equal((await place('note')).height, height + 39);
  });

  test('that is long can be scrolled, and stays where it was when another panel comes to the front', async () => {
    const lines = Array.from({ length: 60 }, (_, i) => `Line ${i}`).join('\n\n');
    await setUp([panel('note', 400, 300, { note: 'Long.md' }), panel('clock', 900, 300)], { notes: { 'Long.md': lines } });
    const scrolled = () => desk.page.eval(`document.querySelector('.note-body').scrollTop`);
    assert.equal((await place('note')).height, 440);
    await wheel('note', 200);
    await wait(300);
    const top = await scrolled();
    assert.ok(top > 100, `${top}`);
    await drag('clock', 50, 50);
    await drag('note', 30, 30);
    assert.equal(await scrolled(), top);
  });

  test('lists all of them when none has been chosen yet, the latest at the top', async () => {
    await setUp([panel('note', 400, 300)]);
    await desk.page.eval(`['Oldest', 'B', 'C', 'Work/D', 'E', 'Newest'].forEach((n, i) => hostNotes.files.set(n + '.md', { text: 'This is ' + n, changed: new Date(Date.now() - 1e6 + i * 1e4).toISOString() })); emitHost('notes'); return 1`);
    await still();
    assert.deepEqual(await texts('.choice button'), ['New note', 'Newest', 'E', 'D Work', 'C', 'B', 'Oldest']);
    await click('.choice button', 'D');
    assert.equal((await saved())[0].note, 'Work/D.md');
    assert.equal(await says('note'), 'D This is Work/D');
  });

  test('leads back to the list of all notes', async () => {
    await setUp([panel('note', 400, 300)], { notes: { ...notes, 'Other.md': 'Something else' } });
    await click('.choice button', 'New note'); // the dead end that was reported: an empty note, and no way back
    assert.equal(await says('note'), 'New note Nothing in it yet.');
    await click('.back');
    assert.equal((await saved())[0].note, undefined);
    assert.deepEqual((await texts('.choice button')).sort(), ['List', 'New note', 'New note', 'Other']);
    await click('.choice button', 'Other');
    assert.equal(await says('note'), 'Other Something else');
    await menu('note', 'Show all notes');
    assert.equal(await count('.choice button'), 4);
    await staysInside('all notes');
  });

  test('has a list that scrolls when there are many, and starts at its top each time', async () => {
    await setUp([panel('note', 400, 300)], { notes: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`Note ${i}.md`, 'Text'])) });
    const scrolled = () => desk.page.eval(`document.querySelector('.note-body').scrollTop`);
    assert.equal((await place('note')).height, 440);
    await wheel('note', 300);
    await wait(300);
    assert.ok(await scrolled() > 100);
    await desk.page.eval(`document.querySelector('.choice button:last-child').click(); return 1`);
    await still();
    await click('.back');
    assert.equal(await count('.choice button'), 41);
    assert.equal(await scrolled(), 0);
  });

  test('that has been deleted says so and offers others', async () => {
    await setUp([panel('note', 400, 300, { note: 'List.md' })], { notes: { ...notes, 'Other.md': 'Something else' } });
    await desk.page.eval(`hostNotes.outside('List.md', null); return 1`);
    await still();
    assert.equal(await says('note'), 'List This note is gone. Which one should be here instead? New note Other');
    await click('.desk-title');
    assert.deepEqual(await calls('notes.open'), []);
    await click('.choice button', 'Other');
    assert.equal(await says('note'), 'Other Something else');
  });

  test('that another program holds on to is not taken for deleted', async () => {
    await setUp([], { notes });
    await desk.page.eval(`hostAnswers['notes.read'] = () => Promise.reject(new Error('locked')); return 1`);
    await emit('config', { desk: [panel('note', 400, 300, { note: 'List.md' })] });
    await still();
    assert.equal(await says('note'), "List This note can't be read right now.");
  });

  test('can be a new one, which opens to be written', async () => {
    await setUp([panel('note', 400, 300)]);
    await click('.choice button', 'New note');
    assert.equal((await saved())[0].note, 'New note.md');
    assert.deepEqual(await calls('notes.open'), [{ id: 'New note.md' }]);
    assert.equal(await says('note'), 'New note Nothing in it yet.');
  });

  test('can be changed for another one in the menu', async () => {
    await setUp([panel('note', 400, 300, { note: 'List.md' })], { notes: { ...notes, 'Other.md': 'Something else' } });
    await menu('note', 'Show another note', 'Other');
    assert.equal(await says('note'), 'Other Something else');
    await menu('note', 'Open the note');
    assert.deepEqual(await calls('notes.open'), [{ id: 'Other.md' }]);
  });

  test('opens its links in the browser and never leaves the page', async () => {
    await setUp([panel('note', 400, 300, { note: 'Links.md' })], { notes: { 'Links.md': 'See [this](https://example.com/a?b=c).' } });
    await click('.md a');
    assert.deepEqual(await calls('link.open'), [{ url: 'https://example.com/a?b=c' }]);
    assert.ok(await shows('.desk-panel'));
  });
});

describe('light on the PC', () => {
  const watch = () => countFrom(desk.page), done = () => counted(desk.page);
  const nothing = { frames: 0, drawn: 0, changes: 0, calls: 0 };
  /** Not in the moment in which the clock moves on. */
  const farFromTheMinute = async (seconds) => { const left = 60 - new Date().getSeconds(); if (left <= seconds + 1) await wait((left + 1) * 1000); };

  test('nothing happens while nothing changes', async () => {
    await setUp([...every(), ...every(900, { bare: true }).map((p) => ({ ...p, id: `${p.id}-bare` }))], { notes: { 'List.md': list } });
    await emit('system', reading());
    await still();
    await farFromTheMinute(4);
    await wait(1000);
    await watch();
    await wait(2500);
    assert.deepEqual(await done(), nothing);
  });

  test('a reading only changes the graphs, and no frame is painted for it', async () => {
    await setUp(every(), { notes: { 'List.md': list } });
    await emit('system', reading());
    await still();
    await desk.page.eval(`for (const id of ['clock', 'calendar', 'note']) document.querySelector('[data-id="' + id + '"]').dataset.watched = ''; return 1`);
    await watch();
    await desk.page.eval(`window.elsewhere = 0; new MutationObserver((list) => { elsewhere += list.filter((m) => m.target.closest?.('[data-watched]') || m.target.parentElement?.closest('[data-watched]')).length; }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true }); return 1`);
    await emit('system', reading({ cpu: 55 }));
    await wait(200);
    const { drawn, changes, calls } = await done();
    assert.deepEqual({ drawn, calls, elsewhere: await desk.page.eval('elsewhere') }, { drawn: 0, calls: 0, elsewhere: 0 });
    assert.ok(changes > 0);
  });

  test('dragging a panel paints no frame again, except glass, which shows what is behind it', async () => {
    for (const [theme, glass] of [['classic-red', false], ['liquid-glass', true]]) {
      await setUp([panel('clock', 400, 300), panel('network', 900, 300)], { theme });
      await watch();
      await drag('clock', 150, 120);
      const { drawn } = await done();
      assert.equal(drawn > 0, glass, `${theme}: ${drawn}`);
    }
  });

  test('while nobody can see the panels everything waits, and is right again afterwards', async () => {
    await setUp(every(), { notes: { 'List.md': list } });
    await emit('state', { paused: true });
    await wait(200);
    await watch();
    await emit('config', { theme: 'neon-hud' });
    await desk.page.eval(`hostNotes.outside('List.md', '- [x] All done'); return 1`);
    await wait(700);
    const { frames, drawn } = await done();
    assert.deepEqual({ frames, drawn, read: await calls('notes.read') }, { frames: 0, drawn: 0, read: [] });
    assert.equal(await count('.box'), 3);
    await emit('state', { paused: false });
    await still();
    assert.ok((await done()).drawn > 0);
    assert.equal(await count('.box'), 1);
  });

  test('panels that are put up while nobody looks are ready when somebody does', async () => {
    await emit('state', { paused: true });
    await setUp(every(), { notes: { 'List.md': list } });
    assert.equal(await count('.desk-panel[data-waiting]'), 0);
  });
});

describe('their look', () => {
  for (const theme of ['classic-red', 'liquid-glass', 'neon-hud', 'aurora', 'matrix-terminal', 'retro-crt', 'solar-flare', 'titanium', 'cursex-crimson']) {
    test(`${theme} is drawn inside the window, in every size`, async () => {
      await setUp([...every(), ...every(900, { size: 0.6 }).map((p) => ({ ...p, id: `${p.id}-small` })), panel('clock', 1180, 700, { id: 'large', size: 1.45 })], { theme, notes: { 'List.md': list } });
      await emit('system', reading());
      await still();
      await staysInside(theme);
    });
  }

  test('without a frame, with a menu and with a message nothing is drawn outside the window either', async () => {
    await setUp(every(20, { bare: true }), { notes: { 'List.md': list } });
    await emit('system', reading());
    await still();
    await staysInside('bare');
    await menu('system');
    await staysInside('with a menu');
    await click('.menu button', 'Remove');
    await staysInside('with a message');
  });

  test('text on glass is dark where the wallpaper is bright', async () => {
    await desk.page.eval(`
      const c = new OffscreenCanvas(${WIDTH}, ${HEIGHT}), x = c.getContext('2d');
      x.fillStyle = '#101820'; x.fillRect(0, 0, ${WIDTH}, ${HEIGHT}); x.fillStyle = '#f4efe6'; x.fillRect(${WIDTH} / 2, 0, ${WIDTH} / 2, ${HEIGHT});
      const url = URL.createObjectURL(await c.convertToBlob());
      hostAnswers['wallpaper.get'] = () => url;
      return 1`);
    await setUp([panel('clock', 100, 100), panel('network', 1000, 100)], { theme: 'liquid-glass' });
    const dark = (id) => desk.page.eval(`'bright' in document.querySelector('[data-id="${id}"]').dataset`);
    assert.deepEqual([await dark('clock'), await dark('network')], [false, true]);
    await drag('clock', 900, 400);
    assert.equal(await dark('clock'), true);
  });

  test('a PC that can not draw the frames gets plain ones', async () => {
    await desk.page.eval(`OffscreenCanvas.prototype.getContext = ((real) => function (kind, ...a) { return kind === 'webgl2' ? null : real.call(this, kind, ...a); })(OffscreenCanvas.prototype.getContext); return 1`);
    await setUp([panel('clock', 400, 300)]);
    assert.ok(await shows('.desk-panel .surface-plain'));
    assert.equal(await count('.desk-panel canvas:not([hidden])'), 0);
  });
});

describe("the dock's menu", () => {
  const open = async () => {
    const dock = await desk.browser.open(`${address}?plain`);
    await dock.send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: 680, deviceScaleFactor: 1, mobile: false, screenWidth: WIDTH, screenHeight: HEIGHT });
    await dock.eval(`while (!document.querySelector('.tile') || !window.areas?.bar) await new Promise((r) => setTimeout(r, 20)); return 1`);
    await wait(700);
    const [x, y, , height] = (await dock.eval('areas')).bar;
    await dock.click(x + 6, y + height / 2, 'right');
    const press = async (name, selector = '.menu button') => {
      await wait(250);
      const at = await dock.eval(`const e = [...document.querySelectorAll('${selector}')].find((e) => e.querySelector('span')?.textContent === '${name}' || e.textContent === '${name}'); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }`);
      assert.ok(at, `There is no "${name}"`);
      await dock.click(at.x, at.y);
      await wait(120);
    };
    await press('Desktop panels');
    // Edge hardly draws a page that lies behind another one.
    const settled = async () => { await desk.page.send('Page.bringToFront'); await still(); await dock.send('Page.bringToFront'); };
    const ticked = () => dock.eval(`[...document.querySelectorAll('.menu-list button')].filter((b) => b.querySelector('.mark')).map((b) => b.innerText.trim())`);
    return { dock, press, settled, ticked, kinds: async () => (await saved()).map((p) => p.kind) };
  };

  test('puts each kind on the desktop, in a free spot from the top right, and takes it off again', async () => {
    const { dock, press, settled, ticked, kinds } = await open();
    for (const name of ['Clock', 'System', 'Network', 'Drives', 'Calendar', 'Note']) await press(name);
    assert.deepEqual(await ticked(), ['Clock', 'System', 'Network', 'Drives', 'Calendar', 'Note']);
    await settled();
    assert.equal(await count('.desk-panel'), 6);
    assert.deepEqual((await spots()).map(([, ...at]) => at), [[1304, 20], [1304, 178], [1304, 430], [1304, 618], [1016, 20], [1016, 296]]);
    // None on top of another one or under the dock.
    const { bar } = await dock.eval('areas'), all = [...(await areas()).panels, [bar[0], bar[1] + HEIGHT - 680, bar[2], bar[3]]];
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => assert.ok(a[0] + a[2] <= b[0] || b[0] + b[2] <= a[0] || a[1] + a[3] <= b[1] || b[1] + b[3] <= a[1], `${a} and ${b}`)));
    await press('System');
    assert.deepEqual(await kinds(), ['clock', 'network', 'drives', 'calendar', 'note']);
    await press('Undo', '.toast button');
    assert.deepEqual(await kinds(), ['clock', 'system', 'network', 'drives', 'calendar', 'note']);
    assert.deepEqual(dock.problems, []);
    dock.close();
  });

  test('keeps new ones away from the dock, from those that are there, and from what they really need', async () => {
    // A fourth and fifth drive make their panel taller than the dock would guess.
    await setUp([panel('drives', 1304, 20)]);
    await emit('system', reading({ drives: ['C:', 'D:', 'E:', 'F:', 'G:'].map((name) => ({ name, label: '', free: 1, total: 2 })) }));
    await still();
    const { dock, press, settled } = await open();
    await desk.page.eval(`emitHost('config', { desk: hostConfig.desk }); return 1`);
    await dock.eval(`emitHost('config', { desk: ${JSON.stringify(await saved())} }); return 1`);
    await press('Clock');
    await settled();
    const { y, height } = await place('drives');
    assert.deepEqual((await spots()).at(-1).slice(1), [1304, y + height + 12]);
    dock.close();
  });

  test('has more than one note, locks and removes all', async () => {
    const { dock, press, settled, ticked, kinds } = await open();
    await press('Note');
    await press('Another note');
    await press('Clock');
    await press('Lock all in place');
    assert.deepEqual(await ticked(), ['Clock', 'Note', 'Lock all in place']);
    assert.equal(await desk.page.eval('hostConfig.deskLocked'), true);
    await press('Note');
    assert.deepEqual([await kinds(), await dock.eval(`document.querySelector('.toast span').textContent`)], [['clock'], 'Removed 2 note panels']);
    await press('Undo', '.toast button');
    await press('Remove all');
    assert.deepEqual([await kinds(), await dock.eval(`document.querySelector('.toast span').textContent`)], [[], 'Removed 3 panels']);
    await press('Undo', '.toast button');
    assert.deepEqual(await kinds(), ['note', 'note', 'clock']);
    await settled();
    assert.equal(await count('.desk-panel'), 3);
    dock.close();
  });
});

test('nothing went wrong behind the scenes', () => assert.deepEqual(desk.page.problems, []));
