// Takes the pictures in the README again, from the dock's own pages: node docs/make-pictures.mjs [name...]
// With the ids of looks among the names, "looks" only takes those.
// Uses the icons of the dock in dist\w0rmerDock2, or of the one in settings when nothing is built yet. The notes in them
// are the examples of the stand-in for the program (mockNotes.ts), never anybody's own.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { startServer, address } from '../tests/Ui.E2E/setup.mjs';
import { startBrowser, wait } from '../tests/Ui.E2E/page.mjs';
import { landscape, moods } from './landscape.mjs';
import { animatedWebp, stopwatch } from './moving-picture.mjs';

const root = resolve(import.meta.dirname, '..'), out = resolve(import.meta.dirname, 'pictures');
const docs = import.meta.dirname; // the pictures of the notes and the panels lie here, as PNG
const look = (id) => JSON.parse(readFileSync(resolve(root, 'themes', `${id}.json`), 'utf8'));
const WIDTH = 1000, SHARP = 2;

// ---- the dock on a painted desktop ------------------------------------------------------------------------------------

/** Opens the dock (or Style Studio) with nothing behind it, so that a picture can have round corners. */
async function open(browser, width, height, path = '', sharp = SHARP, first = '.tile, .thumb') {
  const page = await browser.open('about:blank');
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${stopwatch})(); ${tenOhEight}` });
  await page.go(address + path);
  await page.size(width, height, sharp);
  await page.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  await page.eval(`
    while (!document.querySelector('${first}')) await new Promise((r) => setTimeout(r, 20));
    document.documentElement.style.background = 'none';
    window.landscape = ${landscape};
    const back = Object.assign(document.createElement('div'), { id: 'desktop' });
    back.style.cssText = 'position: fixed; inset: 0; z-index: -1; border-radius: 16px; background-size: 100% 100%';
    document.body.append(back);
    window.allApps = structuredClone(hostConfig.items).flatMap((i) => i.items ?? [i]);
    return 1`);
  return page;
}

/** Waits until the graphics card has every look on the page ready and everything has moved into place. */
const ready = async (page, more = 500) => {
  await wait(200);
  await page.eval(`
    const places = () => [...document.querySelectorAll('.tile, .cell, canvas')].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width].join(); }).join();
    for (let same = 0, before = ''; same < 12;) {
      await new Promise(requestAnimationFrame); // a page in the background may not have drawn anything for a while
      const now = places();
      same = now === before && !document.querySelector('canvas[data-waiting]') ? same + 1 : 0;
      before = now;
    }
    return 1`);
  await wait(more);
};

/** Paints the desktop and shows it to the glass as well. */
const desktop = (page, mood, seed = 3) => page.eval(`
  const picture = landscape(innerWidth, innerHeight, devicePixelRatio, ${JSON.stringify(moods[mood])}, ${seed});
  const url = URL.createObjectURL(await picture.convertToBlob());
  document.getElementById('desktop').style.backgroundImage = 'url(' + url + ')';
  hostAnswers['wallpaper.get'] = () => url;
  emitHost('wallpaper', url);
  return 1`);

/** Puts these apps on the bar, or others in place of those that are not on your dock. A nested list is a folder: [name, ...apps]. */
const icons = (page, names, more = {}) => page.eval(`
  const spare = allApps.filter((a) => !${JSON.stringify(names.flat())}.some((name) => a.name.startsWith(name)));
  const app = (name) => { const found = allApps.find((a) => a.name.startsWith(name)); return found ? { ...found, name } : spare.shift(); };
  const items = ${JSON.stringify(names)}.map((n) => Array.isArray(n) ? { id: n[0], kind: 'folder', name: n[0], items: n.slice(1).map(app).filter(Boolean) } : app(n)).filter(Boolean);
  emitHost('config', { edge: 'bottom', hover: 'pop', hoverScale: 1.2, animations: 1, hoverLight: 'look', showNames: true, showSystemInfo: false, plateSize: 52, gap: 10, items, ...${JSON.stringify(more)} });
  return items.length`);

/** Little instruments for the bar, and what they show in the pictures. */
const widget = (widget, face) => ({ id: widget + (face ?? ''), kind: 'widget', name: widget, widget, ...(face && { face }) });
const readings = { cpu: 23, gpu: 61, memory: 48, memoryUsed: 7.7 * 2 ** 30, memoryTotal: 16 * 2 ** 30, driveFree: 2 ** 37 };
const divider = (id) => ({ id, kind: 'divider', name: '' });
/** Programs that are open, each with the picture of an app on your dock. A window is a title, or more than that: { title, front, away, calls }. */
const windows = (page, programs) => page.eval(`
  let id = 0;
  emitHost('open', ${JSON.stringify(programs)}.map(([name, app, ...titles]) => ({ id: name, name, items: [], picture: 'icons/' + allApps.find((a) => a.name.startsWith(app)).icon,
    windows: titles.map((t) => ({ id: ++id, ...(typeof t === 'string' ? { title: t } : t) })) })));
  return id`);
/** Where something on the page is, in the middle of it. */
const middle = (page, selector) => page.eval(`const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }`);
/** It is always eight minutes past ten there. */
const tenOhEight = 'Date = class extends Date { constructor(...at) { super(...(at.length ? at : [2026, 0, 5, 10, 8])); } }';

const picture = async (page, clip) =>
  Buffer.from((await page.send('Page.captureScreenshot', { format: 'webp', quality: 93, ...(clip && { clip: { scale: 1, ...clip } }) })).data, 'base64');

const save = (name, data, folder = out, kind = 'webp') => {
  mkdirSync(folder, { recursive: true });
  writeFileSync(resolve(folder, `${name}.${kind}`), data);
  console.log(`${name}.${kind}`.padEnd(28), `${Math.round(data.length / 1024)} KB`);
};

/** A page to put pictures together on. It answers with a WebP picture of what the code draws on "c". */
const mix = (mixer, width, height, quality, images, code) => mixer.eval(`
  const load = async (d) => createImageBitmap(await (await fetch('data:image/png;base64,' + d)).blob());
  const images = await Promise.all(${JSON.stringify(images)}.map(load)), canvas = new OffscreenCanvas(${width}, ${height}), c = canvas.getContext('2d');
  ${code}
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/webp', quality: ${quality} })).arrayBuffer()).toBase64()`).then((d) => Buffer.from(d, 'base64'));

/** The CurseX family is shown with a gauge and an open program, because both look different there. Cyber Pulse needs room for its bars. */
const FAMILY = { 'cursex-neon-hud': 7, 'cursex-dark-glass': 7, 'cursex-metal-core': 7, 'cursex-cyber-pulse': 6, 'cursex-elite': 7 };
const curseX = async (page, id, more = {}, apps = FAMILY[id]) => {
  const names = ['This PC', 'Brave', 'Discord', 'Steam', 'Premiere', 'Visual Studio Code', 'Notepad++', 'Everything'].slice(0, apps);
  await icons(page, names, { theme: id, open: { apps: [], others: true }, ...more });
  await page.eval(`
    emitHost('config', { items: [...hostConfig.items, ...${JSON.stringify([divider('one'), widget('memory')])}] });
    emitHost('system', ${JSON.stringify({ ...readings, memory: 85, memoryUsed: 13.6 * 2 ** 30 })});
    return 1`);
  await windows(page, [['x32dbg', 'x32dbg', { title: 'One', front: true }, 'Two']]);
};

const POINTER = 'M.6.9v13.6l3.2-3 2 4.9 2.3-1-2-4.7h4.4z';

const SIX = ['Brave', 'Discord', 'Steam', 'Premiere', 'Visual Studio Code', 'Everything'];

const TEN = ['This PC', 'Brave', 'Discord', 'Steam', 'Premiere', 'Visual Studio Code', 'Notepad++', 'Everything', 'x32dbg', 'MobaXterm'];

/** The example in the README. */
const toxic = { id: 'toxic', name: 'Toxic', accent: '#39ff14', material: 'carbon', glow: 24, glowStrength: 0.5, embers: 0.6 };

// ---- the notes window ---------------------------------------------------------------------------------------------------

/** One more note for the pictures, with all that a note can hold. */
const newPC = `## To do

- [x] Copy the dock folder over
- [x] Pick a look
- [ ] Set up the printer

## Drives

| Drive | Used for |   Free |
| ----- | -------- | -----: |
| C:    | Windows  | 412 GB |
| E:    | Projects | 1.1 TB |
| F:    | Backups  | 2.6 TB |

Copy this week's photos to the backup drive:

\`\`\`
$photos = "E:\\Photos"
Get-ChildItem $photos -Recurse -File |
    Where-Object { $_.LastWriteTime -gt (Get-Date).AddDays(-7) } |
    Copy-Item -Destination "F:\\Backup"
\`\`\`
`;

/** The notes window on the example notes, with a few of them open in tabs, the one above in front. Returns a PNG of it. */
async function notesWindow(browser, width, height, then) {
  const page = await browser.open(`${address}notes.html?theme=classic-red`);
  await page.size(width, height, SHARP);
  await page.eval(`
    const pause = () => new Promise((r) => setTimeout(r, 250));
    while (!document.querySelector('.note-card')) await pause();
    hostNotes.outside('Home/New PC.md', ${JSON.stringify(newPC)});
    await pause();
    for (const id of ['Shopping.md', 'Home/Router.md', 'Home/New PC.md']) { emitHost('showNote', id); await pause(); }
    return 1`);
  await then?.(page);
  await wait(900); // the language of the code is guessed once all is still
  const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
  await page.send('Page.close');
  return data;
}

/** A window on the painted desktop, as Style Studio is shown. Below it there is room for the dock, if it gets one. */
async function onDesktop(browser, shot, { width, height, top = 30 }, dock) {
  const page = await open(browser, WIDTH, height);
  await desktop(page, 'classic-red');
  if (dock) await dock(page);
  else await page.eval(`document.querySelector('.dock').remove(); return 1`);
  await page.eval(`
    document.getElementById('desktop').insertAdjacentHTML('beforeend', \`<img src="data:image/png;base64,${shot}" style="position: absolute; left: ${(WIDTH - width) / 2}px; top: ${top}px;
      width: ${width}px; border-radius: 9px; box-shadow: 0 0 0 1px rgb(255 255 255 / .16), 0 26px 60px rgb(0 0 0 / .6), 0 6px 16px rgb(0 0 0 / .4)">\`);
    await document.querySelector('#desktop img').decode();
    return 1`);
  await ready(page);
  const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
  await page.send('Page.close');
  return Buffer.from(data, 'base64');
}

/** A look at work: the pointer comes in from below, goes along the icons, starts one, and leaves again. "fill" puts the icons on the bar. */
async function film(browser, id, height, quality, fill) {
  const sharp = 1.5, FRAME = 50, page = await open(browser, WIDTH, height, '', sharp);
  await desktop(page, id);
  await fill(page);
  await page.eval(`
    document.body.insertAdjacentHTML('beforeend', \`<svg id="pointer" width="20" height="30" viewBox="0 0 12 18" style="position: fixed; left: 0; top: 0; z-index: 99; opacity: 0; pointer-events: none;
      filter: drop-shadow(0 2px 3px rgb(0 0 0 / .5))"><path d="${POINTER}" fill="#fff" stroke="#111" stroke-width=".9"/></svg>\`);
    return 1`);
  await ready(page);
  const places = await page.eval(`return [...document.querySelectorAll('.tile .plate')].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }).sort((a, b) => a.x - b.x)`);
  const point = async (x, y, shown) => {
    await page.eval(`Object.assign(document.getElementById('pointer').style, { transform: 'translate(${x}px, ${y}px)', opacity: ${shown} }); return 1`);
    if (shown > 0.5) await page.move(x, y); else await page.leave();
  };
  // Where the pointer is from frame to frame. It comes in from below, goes along the icons, starts one, and leaves again.
  const [from, to] = [places[6], places[3]], ease = (k) => k * k * (3 - 2 * k), START = 62, COUNT = 112;
  const path = (i) => {
    if (i < 6 || i >= 104) return [from.x + 60, height - 8, 0];
    if (i < 14) { const k = ease((i - 6) / 8); return [from.x + 60 * (1 - k), height - 8 + (from.y + 8 - height + 8) * k, Math.min(1, (i - 5) / 4)]; }
    if (i < 50) { const k = ease((i - 14) / 36); return [from.x + (to.x + 5 - from.x) * k, from.y + 8, 1]; }
    if (i < 90) return [to.x + 5, to.y + 8, 1];
    const k = ease((i - 90) / 14);
    return [to.x + 5 + 70 * k, to.y + 8 + (height - 8 - to.y - 8) * k, 1 - Math.max(0, (k - 0.6) / 0.4)];
  };
  const whole = { x: 0, y: 0, width: WIDTH, height }, band = { x: 0, y: 16, width: WIDTH, height: 180 }, frames = []; // the corners are round
  await page.eval('holdClock(); await passTime(1000); return 1');
  for (let i = 0; i < COUNT; i++) {
    await point(...path(i));
    if (i === START) { await page.down(); await page.up(); }
    await page.eval(`await passTime(${FRAME}); return 1`);
    const clip = i ? band : whole;
    const data = Buffer.from((await page.send('Page.captureScreenshot', { format: 'webp', quality, clip: { ...clip, scale: 1 } })).data, 'base64');
    if (i > 1 && frames.at(-1).data.equals(data)) frames.at(-1).duration += FRAME;
    else frames.push({ x: clip.x * sharp, y: clip.y * sharp, width: clip.width * sharp, height: clip.height * sharp, duration: FRAME, data });
  }
  save(`look-${id}`, animatedWebp(WIDTH * sharp, height * sharp, frames));
}

// ---- the pictures -------------------------------------------------------------------------------------------------------

const pictures = {
  /** The top of the page: the dock goes through its looks while the mouse glides over it. */
  async hero(browser) {
    // The pointer is on the right for two looks and then on the left for two: those with a logo have it on the left.
    const height = 440, sharp = 1.5, looks = ['cursex-elite', 'shade-gpt', 'aurora', 'solar-flare', 'cursex-metal-core', 'cursex-cyber-pulse', 'classic-red', 'liquid-glass-ice'];
    const FRAME = 50, EACH = 36, FADE = 8, total = looks.length * EACH;
    const band = { x: 0, y: 226, width: WIDTH, height: 198 }; // all that moves while a look is on
    const whole = { x: 0, y: 0, width: WIDTH, height };

    const record = async (id, k) => {
      const page = await open(browser, WIDTH, height, '', sharp), { name, accent = '#ff0000', padY = 23, logoRoom = 0 } = look(id);
      await page.eval(`
        document.head.insertAdjacentHTML('beforeend', \`<style>
          #title { position: fixed; inset: 58px 0 auto; text-align: center; color: #fff; font-family: Bahnschrift; pointer-events: none }
          #title h1 { margin: 0; font-size: 82px; line-height: 1; font-weight: 700; letter-spacing: -.01em; text-shadow: 0 2px 26px rgb(0 0 0 / .45) }
          #title b { color: ${accent}; text-shadow: 0 0 26px color-mix(in srgb, ${accent} 70%, transparent) }
          #title p { margin: 14px 0 0; font-size: 16px; font-weight: 600; letter-spacing: .42em; text-indent: .42em; text-transform: uppercase; opacity: .82; text-shadow: 0 1px 10px rgb(0 0 0 / .6) }
          #pointer { position: fixed; left: 0; top: 0; z-index: 99; pointer-events: none; filter: drop-shadow(0 2px 3px rgb(0 0 0 / .5)) }</style>\`);
        document.body.insertAdjacentHTML('beforeend', \`<div id="title"><h1>w<b>0</b>rmerDock <b>2</b></h1><p>${name}</p></div>
          <svg id="pointer" width="20" height="30" viewBox="0 0 12 18"><path d="${POINTER}" fill="#fff" stroke="#111" stroke-width=".9"/></svg>\`);
        window.glide = async (n) => {
          const x = innerWidth / 2 + 288 * Math.sin((n / ${total}) * 4 * Math.PI), y = areas.bar[1] + areas.bar[3] / 2 + 5;
          document.getElementById('pointer').style.transform = 'translate(' + x + 'px, ' + y + 'px)';
          document.querySelector('.dock').dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true }));
          await passTime(${FRAME});
        };
        return 1`);
      await desktop(page, id);
      // Beside a wide logo there is room for fewer, or the wave would push the ends of the bar out of the picture.
      const wide = logoRoom > 200, workshop = ['Workshop', 'Visual Studio Code', 'Notepad++', 'x32dbg', 'MobaXterm'];
      await icons(page, wide ? ['This PC', 'Brave', 'Discord', 'Steam', 'Premiere', workshop, 'Visual Studio Code', 'Everything']
        : ['This PC', 'Brave', 'Discord', ['Games', 'Steam', 'Discord'], 'Steam', 'Premiere', workshop, 'Visual Studio Code', 'Everything', 'MobaXterm'],
        { theme: id, plateSize: logoRoom > 400 ? 46 : 52, hover: 'wave', hoverScale: 1.45, showNames: false, edgeMargin: 74 - padY });
      await ready(page);
      const first = k * EACH - FADE / 2, count = EACH + FADE, frames = [];
      await page.eval(`holdClock(); for (let i = 24; i > 0; i--) await glide(${first} - i); return 1`);
      for (let i = 0; i < count; i++) {
        await page.eval(`await glide(${first + i}); return 1`);
        const fading = i < FADE || i >= count - FADE;
        const { data } = await page.send('Page.captureScreenshot', { ...(fading ? { format: 'png', optimizeForSpeed: true } : { format: 'webp', quality: 74 }), clip: { ...(fading ? whole : band), scale: 1 } });
        frames.push(data);
      }
      await page.send('Page.close');
      return frames;
    };

    // Two at a time. Each look is recorded a little longer than it is shown, to fade into the next one.
    const takes = [], waiting = [...looks.entries()];
    await Promise.all([1, 2].map(async () => { for (let next; (next = waiting.shift());) takes[next[0]] = await record(next[1], next[0]); }));

    const mixer = await browser.open('about:blank');
    const at = (area) => ({ x: area.x * sharp, y: area.y * sharp, width: area.width * sharp, height: area.height * sharp, duration: FRAME });
    const film = [];
    for (const [k, frames] of takes.entries()) {
      const before = takes.at(k - 1).slice(-FADE);
      for (let i = 0; i < FADE; i++) {
        const data = await mix(mixer, WIDTH * sharp, height * sharp, i === FADE - 1 ? 0.9 : 0.72, [before[i], frames[i]],
          `c.drawImage(images[0], 0, 0); c.globalAlpha = ${(i + 1) / FADE}; c.drawImage(images[1], 0, 0);`);
        film.push({ ...at(whole), data });
      }
      for (const data of frames.slice(FADE, -FADE)) film.push({ ...at(band), data: Buffer.from(data, 'base64') });
    }
    save('hero', animatedWebp(WIDTH * sharp, height * sharp, film));
  },

  /** These two are at their best while something happens: the light follows the mouse, and then an app is started. */
  async shade(browser) {
    const height = 210, plateSize = 48, tall = plateSize * (1 + (2 * look('shade-gpt').padY) / 52);
    await film(browser, 'shade-gpt', height, 80, (page) =>
      icons(page, ['This PC', 'Brave', 'Discord', 'Steam', 'Premiere', 'Visual Studio Code', 'Notepad++', 'Everything'], { theme: 'shade-gpt', plateSize, edgeMargin: Math.round((height - tall) / 2) }));
  },
  async pulse(browser) {
    await film(browser, 'cursex-cyber-pulse', 210, 74, (page) => curseX(page, 'cursex-cyber-pulse', { edgeMargin: 42 }));
  },

  /** The CurseX family on one poster. */
  async family(browser) {
    const wide = 826, tall = 136, plateSize = 43, page = await open(browser, wide, tall);
    const family = [['neon-hud', 'Neon HUD', 'Futuristic'], ['dark-glass', 'Dark Glass', 'Clean &amp; modern'], ['metal-core', 'Metal Core', 'Bold &amp; strong'], ['cyber-pulse', 'Cyber Pulse', 'Animated'], ['elite', 'Elite', 'Premium']];
    await page.eval(`document.getElementById('desktop').remove(); return 1`);
    const rows = [];
    for (const [name, title, text] of family) {
      await curseX(page, `cursex-${name}`, { plateSize, edgeMargin: name === 'cyber-pulse' ? 16 : 30 });
      await ready(page, 700);
      const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
      rows.push(`<div class="row"><p><b>${title}</b>${text}</p><img src="data:image/png;base64,${data}"></div>`);
    }
    const logo = await page.eval(`return document.querySelector('.cursex').outerHTML`);
    await page.send('Page.close');

    const sheet = await open(browser, WIDTH, 838);
    await sheet.eval(`
      document.querySelector('.dock').remove();
      document.getElementById('desktop').innerHTML = ${JSON.stringify(`<style>
        #desktop { overflow: hidden; --accent: #ff1428; color: #fff; font-family: Bahnschrift, sans-serif; background:
          radial-gradient(46% 24% at 50% 8%, rgb(255 20 40 / .34), transparent), radial-gradient(38% 30% at 0% 100%, rgb(255 20 40 / .2), transparent), radial-gradient(34% 34% at 100% 62%, rgb(255 20 40 / .16), transparent),
          repeating-linear-gradient(103deg, rgb(255 255 255 / .016) 0 1px, transparent 1px 5px), linear-gradient(#0d0709, #060405) }
        #desktop .cursex { position: absolute !important; left: 314px !important; top: 22px !important; width: 372px !important; height: 142px !important; filter: drop-shadow(0 0 22px rgb(255 20 40 / .5)) }
        #desktop .behind .cursex { left: 560px !important; top: -190px !important; width: 1900px !important; height: 726px !important; opacity: .05; filter: none }
        #desktop h2 { position: absolute; inset: 158px 0 auto; margin: 0; text-align: center; font-size: 15px; font-weight: 600; letter-spacing: .52em; text-indent: .52em; text-transform: uppercase; color: #d9d3d5 }
        #desktop .row { position: absolute; left: 0; width: 100%; height: ${tall}px }
        #desktop .row img { position: absolute; left: ${WIDTH - wide - 6}px; top: 0; width: ${wide}px }
        #desktop .row p { position: absolute; left: 30px; top: 50%; translate: 0 -50%; margin: 0; padding-left: 12px; border-left: 3px solid var(--accent); font-size: 13px; line-height: 1.35; color: #a89fa2 }
        #desktop .row b { display: block; font-size: 20px; line-height: 1.15; font-weight: 700; color: #fff; text-transform: uppercase; letter-spacing: .01em }</style>
        <div class="behind">`)} + ${JSON.stringify(logo)} + '</div>' + ${JSON.stringify(logo)} + '<h2>Custom dock themes</h2>' + ${JSON.stringify(rows.join(''))};
      document.querySelectorAll('#desktop .row').forEach((row, i) => { row.style.top = 192 + i * 125 + 'px'; });
      await Promise.all([...document.querySelectorAll('#desktop img')].map((i) => i.decode()));
      return 1`);
    await wait(500);
    save('cursex', await picture(sheet));
  },

  /** Every other look that comes with the dock, at the size it has on the desktop, and one skin made in Photoshop. */
  async looks(browser) {
    const height = 190, skin = 'v1-dock-jay-pink', page = await open(browser, 500, height);
    const looks = await page.eval(`return hostThemes.filter((t) => (t.builtIn && !['shade-gpt', 'cursex-cyber-pulse'].includes(t.id)) || t.id === '${skin}').map((t) => ({ padY: 23, ...t }))`);
    for (const { id, padY, group } of looks) {
      if (only.length && !only.includes(id)) continue;
      // Much of what makes a special look happens at its ends, so those get more room. Some have a row of the page to themselves.
      const [width, apps] = FAMILY[id] || ['neon-hud-overdrive', 'cursex-crimson', skin].includes(id) ? [WIDTH, TEN] : group === 'special' ? [630, SIX.slice(0, 5)] : [500, SIX];
      await page.size(width, height, SHARP);
      await desktop(page, moods[id] ? id : 'blue-pink');
      const edgeMargin = Math.round((height - 52 - 2 * padY) / 2);
      if (FAMILY[id]) await curseX(page, id, { edgeMargin });
      else await icons(page, apps, { theme: id, edgeMargin, open: { apps: [], others: false } });
      await ready(page, 900);
      save(`look-${id === skin ? 'photoshop' : id}`, await picture(page));
    }
  },

  /** What an icon can do under the mouse: seven lights and five movements, side by side. */
  async hover(browser) {
    const sharp = 1.5, FRAME = 50, COUNT = 52, height = 392, top = 46;
    // Each light in the look that comes with it, but for the rim: ShadeGPT is too wide for this.
    const lights = [['glow', 'Brave', 'titanium'], ['ring', 'Discord', 'aurora'], ['rim', 'Notepad++', 'classic-red'], ['beam', 'Steam', 'steam-inspired'],
      ['shine', 'Premiere', 'liquid-glass-ice'], ['sparks', 'Visual Studio Code', 'cursex-crimson'], ['glitch', 'Everything', 'matrix-terminal']];
    const cells = [
      ...lights.map(([hoverLight, app, theme], i) => ({ name: hoverLight, x: 24 + i * 137.5, y: top, width: 127, height: 130, apps: [lights.at(i - 1)[1], app, lights[(i + 1) % lights.length][1]], set: { theme, hoverLight, hover: 'none', plateSize: 64 } })),
      ...['pop', 'wave', 'lift', 'tilt', 'jelly'].map((hover, i) => ({ name: hover, x: 24 + i * 192.5, y: 226, width: 182, height: 130, apps: ['Brave', 'Discord', 'Steam'],
        set: { theme: 'steam-inspired', hover, hoverLight: 'none', hoverScale: 1.35, plateSize: 44, gap: 8 } })),
    ];

    const record = async (cell) => {
      const page = await open(browser, 600, cell.height, '', sharp), left = 300 - cell.width / 2, frames = [];
      await page.eval(`document.getElementById('desktop').style.borderRadius = 0; return 1`);
      await desktop(page, cell.set.theme);
      await icons(page, cell.apps, { showNames: false, ...cell.set, edgeMargin: Math.round((cell.height - cell.set.plateSize * (1 + 2 * look(cell.set.theme).padY / 52)) / 2) });
      await ready(page);
      await page.eval('holdClock(); await passTime(1000); return 1');
      cell.mouse = [];
      for (let i = 0; i < COUNT; i++) {
        const k = (i - 4) / (COUNT - 12), over = k >= 0 && k <= 1;
        const at = !over ? null : { x: cell.set.hover === 'none' ? cell.width / 2 + 9 : cell.width * (0.02 + 0.96 * k), y: cell.height / 2 + 8 };
        if (at) await page.move(left + at.x, at.y);
        else await page.leave();
        await page.eval(`await passTime(${FRAME}); return 1`);
        cell.mouse.push(at);
        frames.push((await page.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, clip: { x: left, y: 0, width: cell.width, height: cell.height, scale: 1 } })).data);
      }
      await page.send('Page.close');
      return frames;
    };
    const takes = [], waiting = [...cells.entries()];
    await Promise.all([1, 2].map(async () => { for (let next; (next = waiting.shift());) takes[next[0]] = await record(next[1]); }));

    const mixer = await browser.open('about:blank'), film = [];
    for (let i = 0; i < COUNT; i++) {
      const data = await mix(mixer, WIDTH * sharp, height * sharp, 0.8, takes.map((frames) => frames[i]), `
        const cells = ${JSON.stringify(cells.map(({ name, x, y, width, height, mouse }) => ({ name, x, y, width, height, at: mouse[i] })))};
        c.scale(${sharp}, ${sharp});
        c.beginPath(); c.roundRect(0, 0, ${WIDTH}, ${height}, 16); c.clip();
        const back = c.createRadialGradient(500, 0, 0, 500, 0, 640);
        back.addColorStop(0, '#262a34'); back.addColorStop(1, '#14161c');
        c.fillStyle = back; c.fillRect(0, 0, ${WIDTH}, ${height});
        c.fillStyle = '#a4a9b5'; c.font = '600 12px "Segoe UI"'; c.letterSpacing = '2px';
        c.fillText('LIGHT', 26, 32); c.fillText('MOVEMENT', 26, 212);
        c.letterSpacing = '0px'; c.textAlign = 'center'; c.imageSmoothingQuality = 'high';
        cells.forEach((e, n) => {
          c.save();
          c.beginPath(); c.roundRect(e.x, e.y, e.width, e.height - 14, 10); c.clip();
          c.drawImage(images[n], e.x, e.y - 7, e.width, e.height);
          if (e.at) {
            c.translate(e.x + e.at.x, e.y - 7 + e.at.y); c.scale(1.3, 1.3);
            const arrow = new Path2D('${POINTER}');
            c.fillStyle = '#fff'; c.strokeStyle = '#111'; c.lineWidth = 0.9; c.fill(arrow); c.stroke(arrow);
          }
          c.restore();
          c.fillStyle = '#eef0f4'; c.font = '600 13.5px "Segoe UI"';
          c.fillText(e.name[0].toUpperCase() + e.name.slice(1), e.x + e.width / 2, e.y + e.height + 5);
        });`);
      film.push({ x: 0, y: 0, width: WIDTH * sharp, height: height * sharp, duration: FRAME, data });
    }
    save('hover', animatedWebp(WIDTH * sharp, height * sharp, film));
  },

  /** The same dock, tiny, normal and huge. */
  async sizes(browser) {
    const id = 'steam-inspired', docks = [];
    for (const plateSize of [28, 52, 80]) {
      const tall = Math.round(plateSize * 1.5 + 60), page = await open(browser, WIDTH, tall);
      await page.eval(`document.getElementById('desktop').remove(); return 1`);
      await icons(page, SIX, { theme: id, plateSize, edgeMargin: 30 });
      await ready(page);
      docks.push([tall, (await page.send('Page.captureScreenshot', { format: 'png' })).data]);
      await page.send('Page.close');
    }
    const page = await open(browser, WIDTH, 390);
    await desktop(page, id);
    await page.eval(`
      document.querySelector('.dock').remove();
      document.getElementById('desktop').innerHTML = ${JSON.stringify(docks)}.map(([tall, data], i) => '<img style="position: absolute; left: 0; width: 100%; top: ' + [4, 78, 194][i] + 'px" src="data:image/png;base64,' + data + '">').join('');
      return 1`);
    await wait(400);
    save('sizes', await picture(page));
  },

  async folder(browser) {
    const page = await open(browser, WIDTH, 500);
    await desktop(page, 'liquid-glass');
    await icons(page, ['This PC', 'Brave', 'Discord', ['Workshop', 'Visual Studio Code', 'Notepad++', 'Premiere', 'x32dbg', 'MobaXterm', 'Everything', 'Video2MP3'],
      ['Games', 'Steam', 'Discord'], 'RustDesk'], { theme: 'liquid-glass', edgeMargin: 34 });
    await ready(page);
    const at = await page.eval(`const r = document.querySelector('.dock [data-id="Workshop"] .plate').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }`);
    await page.click(at.x, at.y);
    await page.leave();
    await ready(page);
    save('folder', await picture(page));
  },

  /** Dots under the apps that are open, widgets, and the search at work. */
  async search(browser) {
    const page = await open(browser, WIDTH, 440);
    await desktop(page, 'cursex-crimson');
    await icons(page, ['This PC', 'Brave', 'Discord', 'Steam', ['Workshop', 'Video2MP3', 'Notepad++', 'x32dbg', 'MobaXterm'], 'Premiere', 'Visual Studio Code'], { theme: 'cursex-crimson', edgeMargin: 34 });
    await page.eval(`
      emitHost('config', { items: [...hostConfig.items, ...${JSON.stringify([widget('clock'), widget('cpu'), widget('gpu')])}] });
      emitHost('system', ${JSON.stringify(readings)});
      emitHost('state', { running: hostConfig.items.filter((i) => ['Brave', 'Discord', 'Visual Studio Code'].includes(i.name)).map((i) => i.id) });
      hostAnswers['apps.list'] = ({ store }) => (store ? [] : ['Topaz Video AI', 'Photoshop']).map((name) => ({ name, target: name + '.lnk' }));
      emitHost('command', 'search');
      return 1`);
    await ready(page);
    await page.type('vi');
    await ready(page);
    save('search', await picture(page));
  },

  /** The widgets in the colours of five looks. In the last one the gauges are more than icons. */
  async widgets(browser) {
    const width = 500, height = 150, looks = ['neon-hud', 'liquid-glass-ice', 'titanium', 'cursex-crimson', 'cursex-metal-core'], cells = [];
    const page = await open(browser, width, height);
    await page.eval(`document.getElementById('desktop').style.borderRadius = 0; emitHost('system', ${JSON.stringify(readings)}); return 1`);
    for (const id of looks) {
      if (FAMILY[id]) await page.size(2 * width, height, SHARP);
      await desktop(page, id);
      await icons(page, [], { theme: id, edgeMargin: Math.round((height - 52 - 2 * (look(id).padY ?? 23)) / 2),
        items: [widget('clock'), widget('clock', 'hands'), widget('cpu'), widget('gpu'), widget('memory')] });
      await ready(page, 900);
      cells.push((await page.send('Page.captureScreenshot', { format: 'png' })).data);
    }
    const mixer = await browser.open('about:blank');
    save('widgets', await mix(mixer, 2 * width * SHARP, 3 * height * SHARP, 0.93, cells, `
      c.beginPath(); c.roundRect(0, 0, canvas.width, canvas.height, ${16 * SHARP}); c.clip();
      images.forEach((picture, i) => c.drawImage(picture, (i % 2) * ${width * SHARP}, Math.floor(i / 2) * ${height * SHARP}));`));
  },

  /** Folders, apps and widgets with dividers between them, as four looks draw them. */
  async dividers(browser) {
    const width = 500, height = 132, looks = ['classic-red', 'steam-inspired', 'cursex-crimson', 'matrix-terminal'], cells = [];
    const page = await open(browser, width, height);
    await page.eval(`document.getElementById('desktop').style.borderRadius = 0; emitHost('system', ${JSON.stringify(readings)}); return 1`);
    for (const id of looks) {
      await desktop(page, id);
      const plateSize = 44;
      await icons(page, [['Games', 'Steam', 'Discord'], ['Workshop', 'Visual Studio Code', 'Notepad++', 'x32dbg', 'MobaXterm'], 'Brave', 'Premiere', 'Everything'],
        { theme: id, plateSize, edgeMargin: Math.round((height - plateSize * (1 + 2 * (look(id).padY ?? 23) / 52)) / 2) });
      await page.eval(`
        const [games, workshop, ...apps] = hostConfig.items;
        emitHost('config', { items: [games, workshop, ${JSON.stringify(divider('one'))}, ...apps, ${JSON.stringify(divider('two'))}, ...${JSON.stringify([widget('clock'), widget('cpu')])}] });
        return 1`);
      await ready(page, 900);
      cells.push((await page.send('Page.captureScreenshot', { format: 'png' })).data);
    }
    const mixer = await browser.open('about:blank');
    save('dividers', await mix(mixer, 2 * width * SHARP, 2 * height * SHARP, 0.93, cells, `
      c.beginPath(); c.roundRect(0, 0, canvas.width, canvas.height, ${16 * SHARP}); c.clip();
      images.forEach((picture, i) => c.drawImage(picture, (i % 2) * ${width * SHARP}, Math.floor(i / 2) * ${height * SHARP}));`));
  },

  /** What is open, at the end of the dock, and the list of one program's windows. */
  async openwindows(browser) {
    const page = await open(browser, WIDTH, 400);
    await desktop(page, 'neon-hud');
    await icons(page, ['This PC', ['Workshop', 'Visual Studio Code', 'Notepad++', 'x32dbg', 'MobaXterm'], 'Steam', 'Premiere', 'Everything'],
      { theme: 'neon-hud', edgeMargin: 34, open: { apps: [], others: true } });
    await windows(page, [
      ['Brave', 'Brave', { title: 'Flights to Lisbon - Brave', front: true }, 'How to fold a map - Brave', 'Weather for the weekend - Brave'],
      ['Discord', 'Discord', { title: 'Discord', calls: true }],
      ['Visual Studio Code', 'Visual Studio Code', 'dock.css - Visual Studio Code'],
      ['Notepad++', 'Notepad++', { title: 'packing.txt - Notepad++', away: true }],
    ]);
    await wait(10000); // whoever calls has stopped blinking
    await ready(page);
    const { x, y } = await middle(page, '[data-id="open Brave"]');
    await page.click(x, y);
    await ready(page);
    save('open-windows', await picture(page));
  },

  /** The bar at the top with the menu of a window, and the same bar in other looks. */
  async topbar(browser) {
    const whole = 440, tall = 344, low = 62, gap = 5, cells = []; // of the first, the part with the menu shows
    const take = async (theme, then) => {
      const page = await open(browser, WIDTH, whole, 'top.html?open', SHARP, '.window');
      await page.eval(`document.getElementById('desktop').style.borderRadius = 0; return 1`);
      await desktop(page, theme);
      await page.eval(`emitHost('config', { theme: '${theme}', animations: 1, top: { on: true, theme: '', autoHide: false, narrow: false, apps: [], others: true } }); return 1`);
      await windows(page, [
        ['Brave', 'Brave', { title: 'Flights to Lisbon - Brave', front: true }, 'Weather for the weekend - Brave'],
        ['Visual Studio Code', 'Visual Studio Code', 'dock.css - Visual Studio Code'],
        ['Discord', 'Discord', { title: 'Discord', calls: true }],
        ['Premiere', 'Premiere', { title: 'Summer.prproj - Premiere Pro', away: true }],
        ['Notepad++', 'Notepad++', 'packing.txt - Notepad++'],
      ]);
      await wait(6000); // whoever calls has stopped pulsing
      await ready(page);
      await then?.(page);
      cells.push((await page.send('Page.captureScreenshot', { format: 'png' })).data);
      await page.send('Page.close');
    };
    await take('classic-red', async (page) => {
      const { x, y } = await middle(page, '.window');
      await page.click(x, y, 'right');
      await ready(page);
    });
    for (const theme of ['neon-hud-overdrive', 'liquid-glass-ice', 'titanium']) await take(theme);
    const mixer = await browser.open('about:blank');
    save('top-bar', await mix(mixer, WIDTH * SHARP, (tall + 3 * (low + gap)) * SHARP, 0.93, cells, `
      c.scale(${SHARP}, ${SHARP});
      images.forEach((picture, i) => {
        const y = i && ${tall + gap} + (i - 1) * ${low + gap}, height = i ? ${low} : ${tall};
        c.save();
        c.beginPath(); c.roundRect(0, y, ${WIDTH}, height, 14); c.clip();
        c.drawImage(picture, 0, 0, ${WIDTH * SHARP}, height * ${SHARP}, 0, y, ${WIDTH}, height);
        c.restore();
      });`));
  },

  /** Style Studio above a dock that wears the look being made: the one the README explains. */
  async studio(browser) {
    const size = { width: 1000, height: 592 }, shown = 0.86, themes = JSON.stringify(toxic);
    const studio = await open(browser, size.width, size.height, 'studio.html', SHARP * shown);
    await desktop(studio, 'toxic');
    await icons(studio, TEN, { theme: 'toxic' });
    await studio.eval(`
      document.getElementById('desktop').style.display = 'none';
      const some = ['cursex-metal-core', 'classic-red']; // as many as fit without scrolling
      emitHost('themes', [...hostThemes.filter((t) => some.includes(t.id)), ${themes}]);
      return 1`);
    await ready(studio);
    await studio.eval(`document.querySelector('.looks').scrollTop = 1e4; return 1`);
    await ready(studio);
    const { data } = await studio.send('Page.captureScreenshot', { format: 'png' });

    const page = await open(browser, WIDTH, 740);
    await desktop(page, 'toxic');
    await page.eval(`emitHost('themes', [...hostThemes, ${themes}]); return 1`);
    await icons(page, TEN, { theme: 'toxic', edgeMargin: 22 });
    await page.eval(`
      document.getElementById('desktop').insertAdjacentHTML('beforeend', \`<style>
        .window { position: absolute; left: ${(WIDTH - size.width * shown) / 2}px; top: 30px; width: ${size.width * shown}px; border-radius: 9px; overflow: hidden; background: #202024;
          box-shadow: 0 0 0 1px rgb(255 255 255 / .13), 0 26px 60px rgb(0 0 0 / .6), 0 6px 16px rgb(0 0 0 / .4); color: #e6e6ea; font: 12px/31px "Segoe UI" }
        .window span { padding-left: 14px } .window svg { position: absolute; right: 14px; top: 10px }
        .window img { display: block; width: 100% }</style>
        <div class="window"><span>Style Studio</span><svg width="98" height="11" fill="none" stroke="#c9c9d0"><path d="M0 5.5h10M44.5.5h9v9h-9zM87 .5l10 10M97 .5l-10 10"/></svg>
        <img src="data:image/png;base64,${data}"></div>\`);
      return 1`);
    await ready(page);
    save('studio', await picture(page));
  },

  /** The trick behind icons that match: one plate below, one layer of gloss above. */
  async plates(browser) {
    const page = await open(browser, WIDTH, 380);
    await page.eval(`
      const [{ themeStyle, iconScale }, { completeTheme }] = await Promise.all(['/src/plate/Plate.tsx', '/src/theme/theme.ts'].map((m) => import(m)));
      const plate = (id, name, only = '') => {
        const look = completeTheme(hostThemes.find((t) => t.id === id)), app = allApps.find((a) => a.name.startsWith(name)), share = iconScale(look, app.iconShape) * 100;
        const style = Object.entries(themeStyle(look)).map(([k, v]) => k + ':' + v).join(';').replaceAll('"', "'");
        const layer = { back: '<div class="plate-back"></div>', icon: '<img class="plate-icon' + (share === 100 ? ' full' : '') + '" style="width:' + share + '%;height:' + share + '%" src="icons/' + app.icon + '">', gloss: '<div class="plate-gloss"></div>' };
        return '<div class="plate plate-' + look.plate + '" style="' + style + '">' + (only ? layer[only] : layer.back + layer.icon + layer.gloss) + '</div>';
      };
      const others = ['Brave', 'Discord', 'Visual Studio Code', 'Everything'];
      document.querySelector('.dock').remove();
      document.getElementById('desktop').innerHTML = \`<style>
        #desktop { background: radial-gradient(70% 120% at 22% 40%, #2a2f3a, #14161c 70%); color: #eef0f4; font: 15px/1.4 "Segoe UI" }
        #desktop > div { position: absolute }
        .stack { left: 96px; top: 176px; width: 156px; height: 156px; transform: perspective(1500px) rotateX(58deg) rotateZ(-42deg); transform-style: preserve-3d }
        .stack > div { position: absolute; inset: 0; transform: translateZ(var(--z)); filter: drop-shadow(-14px 14px 12px rgb(0 0 0 / .38)) }
        .stack > div::after { content: ''; position: absolute; inset: 0; box-shadow: inset 0 0 0 1px rgb(255 255 255 / .2) }
        .name { left: 318px; width: 200px; font-weight: 600 } .name small { display: block; color: #a4a9b5; font-size: 12.5px; font-weight: 400 }
        .name::before { content: ''; position: absolute; right: calc(100% + 12px); top: 11px; width: 34px; height: 1px; background: rgb(255 255 255 / .4) }
        .grid { left: 560px; top: 46px; display: grid; grid-template-columns: 86px repeat(4, 60px); gap: 16px; align-items: center }
        .grid div { width: 60px; height: 60px } .grid .plate { width: 100%; height: 100% } .grid span { color: #a4a9b5; font-size: 13px }
        </style>
        <div class="stack"><div style="--z: 0px">\${plate('classic-red', 'Steam', 'back')}</div><div style="--z: 92px">\${plate('classic-red', 'Steam', 'icon')}</div><div style="--z: 184px">\${plate('classic-red', 'Steam', 'gloss')}</div></div>
        <div class="name" style="top: 72px">Gloss<small>light over everything</small></div>
        <div class="name" style="top: 160px">Your icon<small>trimmed and sized to match</small></div>
        <div class="name" style="top: 248px">Back plate<small>the same for every app</small></div>
        <div class="grid">\${[['classic-red', 'Classic'], ['liquid-glass', 'Glass'], ['neon-hud', 'Outline'], ['carbon-metal', 'Metal']].map(([id, title]) => '<span>' + title + '</span>' + others.map((n) => '<div>' + plate(id, n) + '</div>').join('')).join('')}</div>\`;
      return 1`);
    await wait(900);
    save('plates', await picture(page));
  },

  /** How the bar is put together. */
  async layers(browser) {
    const width = 460, height = 150, page = await open(browser, width, height);
    await icons(page, SIX.slice(0, 5), { theme: 'classic-red', hover: 'none', edgeMargin: 26 });
    await page.eval(`document.head.insertAdjacentHTML('beforeend', '<style id="hide"></style>'); return 1`);
    const none = { frame: 0, lightTop: 0, lightBottom: 0, lightSides: 0, glow: 0, glowStrength: 0, innerGlow: 0 };
    const steps = [
      ['The body', 'A rectangle with a dark gradient', { ...none, frame: 0 }],
      ['The frame', 'Always 6 pixels, however long the bar is', { ...none, frame: 6 }],
      ['Light on the edges', 'Brightest in the middle, fading to the ends', { ...none, frame: 6, lightTop: 1, lightBottom: 1, lightSides: 1 }],
      ['Glow', 'Inside at the ends, and softly around the bar', {}],
      ['Plates and icons', 'Back plate, icon, gloss', {}, true],
      ['Other settings, other look', 'The same code, without a new picture', { ...look('neon-hud'), tag: '' }, true],
    ];
    const cells = [];
    for (const [title, text, settings, full] of steps) {
      await page.eval(`emitHost('preview', ${JSON.stringify({ id: 'step', name: 'step', ...settings })}); document.getElementById('hide').textContent = '${full ? '' : '.tile { visibility: hidden }'}'; return 1`);
      await ready(page, 400);
      const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
      cells.push(`<div><img src="data:image/png;base64,${data}"><b><i>${cells.length + 1}</i>${title}</b><span>${text}</span></div>`);
    }
    const sheet = await open(browser, WIDTH, 690);
    await sheet.eval(`
      document.querySelector('.dock').remove();
      document.getElementById('desktop').innerHTML = ${JSON.stringify(`<style>
        #desktop { display: grid; grid-template-columns: 1fr 1fr; place-items: center; padding: 14px 20px 22px; background: radial-gradient(90% 90% at 50% 0%, #262a34, #14161c 75%); color: #eef0f4; font: 14px/1.4 "Segoe UI" }
        #desktop > div { width: ${width}px } img { display: block; width: 100% } b, span { display: block; margin-left: 38px } b { margin-top: -8px; font-size: 16px; font-weight: 600 } i { display: inline-block; width: 22px; color: #ff4d4d; font-style: normal } span { padding-left: 22px; color: #a4a9b5 }</style>`)} + ${JSON.stringify(cells.join(''))};
      return 1`);
    await wait(500);
    save('layers', await picture(sheet));
  },

  /** A note with a heading, a list to tick off, a table and code whose language nobody had to say. */
  async notes(browser) {
    const window = await notesWindow(browser, 920, 750);
    save('notes', await onDesktop(browser, window, { width: 920, height: 810 }), docs, 'png');
  },

  /** All notes on cards, in folders, with one kept at the top and one in the trash. The dock below has the Notes widget. */
  async library(browser) {
    const window = await notesWindow(browser, 920, 540, async (page) => {
      await page.eval(`
        const film = hostNotes.files.get('Home/Film list.md').text;
        hostNotes.outside('Home/Film list.md', null);
        hostNotes.outside('.trash/Home/Film list.md', film);
        document.querySelector('.home').click();
        await new Promise((r) => setTimeout(r, 300));
        return 1`);
      const at = await page.eval(`const r = [...document.querySelectorAll('.note-card')].find((c) => c.textContent.startsWith('Shopping')).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }`);
      await page.click(at.x, at.y, 'right');
      await page.eval(`await new Promise((r) => setTimeout(r, 200)); [...document.querySelectorAll('.popup button')].find((b) => b.textContent.includes('Keep at the top')).click(); return 1`);
      await page.leave();
    });
    save('notes-library', await onDesktop(browser, window, { width: 920, height: 700 }, async (page) => {
      await icons(page, ['This PC', 'Brave', 'Discord', 'Steam', 'Visual Studio Code', 'Everything'], { theme: 'classic-red', edgeMargin: 20 });
      await page.eval(`emitHost('config', { items: [...hostConfig.items, ...${JSON.stringify([widget('notes'), widget('clock')])}] }); return 1`);
    }), docs, 'png');
  },

  /** Panels on the desktop, the dock below them. The panels are a page of their own, as in the program. */
  async panels(browser) {
    const height = 744, panel = (kind, x, y, more) => ({ id: kind, kind, x, y, size: 1, ...more });
    // Three columns from the right, as far apart as panels that snap together.
    const desk = [
      panel('clock', 704, 20), panel('system', 704, 174), panel('network', 704, 426),
      panel('calendar', 416, 20), panel('drives', 416, 296),
      panel('note', 128, 20, { note: 'Shopping.md' }),
    ];
    const gb = 2 ** 30, drives = [{ name: 'C:', label: 'Windows', free: 412 * gb, total: 931 * gb }, { name: 'E:', label: 'Projects', free: 1126 * gb, total: 1863 * gb }];
    // A couple of minutes of readings, so that the graphs have something to show.
    const past = Array.from({ length: 60 }, (_, i) => {
      const wave = (slow, fast, at = 0) => Math.sin(i / slow + at) * 0.7 + Math.sin(i / fast + at * 3) * 0.3;
      return { ...readings, cpu: Math.round(27 + 19 * wave(7, 2)), gpu: Math.round(52 + 24 * wave(11, 3, 2)), memory: Math.round(48 + 3 * wave(19, 5, 4)),
        down: Math.round(2.4e6 + 2.2e6 * wave(8, 2.5, 1)), up: Math.round(2.6e5 + 2.2e5 * wave(6, 1.7, 3)), drives };
    });

    const desktopPage = await browser.open('about:blank');
    await desktopPage.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${stopwatch})(); ${tenOhEight}` });
    await desktopPage.go(`${address}desk.html?theme=classic-red`);
    await desktopPage.size(WIDTH, height, SHARP);
    await desktopPage.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    await desktopPage.eval(`
      for (const end = Date.now() + 10000; !window.hostAnswers || !document.querySelector('#root > *');) {
        if (Date.now() > end) throw new Error('The panels page does not start.');
        await new Promise((r) => setTimeout(r, 20));
      }
      document.documentElement.style.background = 'none';
      window.landscape = ${landscape};
      document.body.insertAdjacentHTML('afterbegin', '<div id="desktop" hidden></div>'); // only for the glass to look at
      return 1`);
    await desktop(desktopPage, 'classic-red'); // the same desktop the glass looks through
    await desktopPage.eval(`
      emitHost('config', { theme: 'classic-red', desk: ${JSON.stringify(desk)}, deskLocked: false });
      for (const reading of ${JSON.stringify(past)}) emitHost('system', reading);
      for (const end = Date.now() + 10000; !document.querySelector('#root canvas, #root svg');) {
        if (Date.now() > end) throw new Error('The panels page draws nothing.');
        await new Promise((r) => setTimeout(r, 50));
      }
      return 1`);
    await ready(desktopPage, 900);
    const { data } = await desktopPage.send('Page.captureScreenshot', { format: 'png' });
    await desktopPage.send('Page.close');

    const page = await open(browser, WIDTH, height);
    await desktop(page, 'classic-red');
    await icons(page, TEN, { theme: 'classic-red', edgeMargin: 20 });
    await page.eval(`
      document.getElementById('desktop').insertAdjacentHTML('beforeend', '<img src="data:image/png;base64,${data}" style="position: absolute; inset: 0; width: 100%">');
      await document.querySelector('#desktop img').decode();
      return 1`);
    await ready(page);
    save('panels', Buffer.from((await page.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'), docs, 'png');
  },
};

const asked = process.argv.slice(2), wanted = asked.filter((name) => name in pictures), only = asked.filter((name) => !(name in pictures));
const [stopServer, browser] = await Promise.all([startServer(), startBrowser(WIDTH, 460)]);
try {
  for (const [name, take] of Object.entries(pictures)) if (!wanted.length || wanted.includes(name)) await take(browser);
} finally {
  await browser.close();
  stopServer();
}
