// Takes the pictures in the README again, from the dock's own pages: node docs/make-pictures.mjs [name...]
// Uses the icons of the dock in dist\w0rmerDock2, or of the one in settings when nothing is built yet.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { startServer, address } from '../tests/Ui.E2E/setup.mjs';
import { startBrowser, wait } from '../tests/Ui.E2E/page.mjs';
import { landscape, moods } from './landscape.mjs';
import { animatedWebp, stopwatch } from './moving-picture.mjs';

const root = resolve(import.meta.dirname, '..'), out = resolve(import.meta.dirname, 'pictures');
const look = (id) => JSON.parse(readFileSync(resolve(root, 'themes', `${id}.json`), 'utf8'));
const WIDTH = 1000, SHARP = 2;

// ---- the dock on a painted desktop ------------------------------------------------------------------------------------

/** Opens the dock (or Style Studio) with nothing behind it, so that a picture can have round corners. */
async function open(browser, width, height, path = '', sharp = SHARP) {
  const page = await browser.open('about:blank');
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${stopwatch})()` });
  await page.go(address + path);
  await page.size(width, height, sharp);
  await page.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  await page.eval(`
    while (!document.querySelector('.tile, .thumb')) await new Promise((r) => setTimeout(r, 20));
    document.documentElement.style.background = 'none';
    window.landscape = ${landscape};
    const back = Object.assign(document.createElement('div'), { id: 'desktop' });
    back.style.cssText = 'position: fixed; inset: 0; z-index: -1; border-radius: 16px; background-size: 100% 100%';
    document.body.append(back);
    window.allApps = structuredClone(hostConfig.items).flatMap((i) => i.items ?? [i]);
    return 1`);
  return page;
}

/** Paints the desktop and shows it to the glass as well. */
const desktop = (page, mood, seed = 3) => page.eval(`
  const picture = landscape(innerWidth, innerHeight, devicePixelRatio, ${JSON.stringify(moods[mood])}, ${seed});
  const url = URL.createObjectURL(await picture.convertToBlob());
  document.getElementById('desktop').style.backgroundImage = 'url(' + url + ')';
  hostAnswers['wallpaper.get'] = () => url;
  emitHost('wallpaper', url);
  return 1`);

/** Puts these apps on the bar. A nested list is a folder: [name, ...apps]. */
const icons = (page, names, more = {}) => page.eval(`
  const app = (name) => { const found = allApps.find((a) => a.name.startsWith(name)); return found && { ...found, name }; };
  const items = ${JSON.stringify(names)}.map((n) => Array.isArray(n) ? { id: n[0], kind: 'folder', name: n[0], items: n.slice(1).map(app).filter(Boolean) } : app(n)).filter(Boolean);
  emitHost('config', { edge: 'bottom', hover: 'pop', hoverScale: 1.2, showNames: true, showSystemInfo: false, plateSize: 52, gap: 10, items, ...${JSON.stringify(more)} });
  return items.length`);

const picture = async (page, clip) =>
  Buffer.from((await page.send('Page.captureScreenshot', { format: 'webp', quality: 93, ...(clip && { clip: { scale: 1, ...clip } }) })).data, 'base64');

const save = (name, data) => {
  mkdirSync(out, { recursive: true });
  writeFileSync(resolve(out, `${name}.webp`), data);
  console.log(`${name}.webp`.padEnd(28), `${Math.round(data.length / 1024)} KB`);
};

const SIX = ['Brave', 'Discord', 'Steam', 'Premiere', 'Visual Studio Code', 'Everything'];

const TEN = ['This PC', 'Brave', 'Discord', 'Steam', 'Premiere', 'Visual Studio Code', 'Notepad++', 'Everything', 'Ghidra', 'MobaXterm'];

/** The example in the README. */
const toxic = { id: 'toxic', name: 'Toxic', accent: '#39ff14', material: 'carbon', glow: 24, glowStrength: 0.5, embers: 0.6 };

// ---- the pictures -------------------------------------------------------------------------------------------------------

const pictures = {
  /** The top of the page: the dock goes through its looks while the mouse glides over it. */
  async hero(browser) {
    const height = 440, sharp = 1.5, looks = ['classic-red', 'neon-hud', 'living-energy', 'liquid-glass', 'carbon-metal'];
    const FRAME = 50, EACH = 48, FADE = 8, total = looks.length * EACH;
    const band = { x: 0, y: 232, width: WIDTH, height: 192 }; // all that moves while a look is on
    const whole = { x: 0, y: 0, width: WIDTH, height };

    const record = async (id, k) => {
      const page = await open(browser, WIDTH, height, '', sharp), { name, accent = '#ff0000', padY = 23 } = look(id);
      await page.eval(`
        document.head.insertAdjacentHTML('beforeend', \`<style>
          #title { position: fixed; inset: 58px 0 auto; text-align: center; color: #fff; font-family: Bahnschrift; pointer-events: none }
          #title h1 { margin: 0; font-size: 82px; line-height: 1; font-weight: 700; letter-spacing: -.01em; text-shadow: 0 2px 26px rgb(0 0 0 / .45) }
          #title b { color: ${accent}; text-shadow: 0 0 26px color-mix(in srgb, ${accent} 70%, transparent) }
          #title p { margin: 14px 0 0; font-size: 16px; font-weight: 600; letter-spacing: .42em; text-indent: .42em; text-transform: uppercase; opacity: .82; text-shadow: 0 1px 10px rgb(0 0 0 / .6) }
          #pointer { position: fixed; left: 0; top: 0; z-index: 99; pointer-events: none; filter: drop-shadow(0 2px 3px rgb(0 0 0 / .5)) }</style>\`);
        document.body.insertAdjacentHTML('beforeend', \`<div id="title"><h1>w<b>0</b>rmerDock <b>2</b></h1><p>${name}</p></div>
          <svg id="pointer" width="20" height="30" viewBox="0 0 12 18"><path d="M.6.9v13.6l3.2-3 2 4.9 2.3-1-2-4.7h4.4z" fill="#fff" stroke="#111" stroke-width=".9"/></svg>\`);
        window.glide = async (n) => {
          const x = innerWidth / 2 + 325 * Math.sin((n / ${total}) * 4 * Math.PI), y = areas.bar[1] + areas.bar[3] / 2 + 5;
          document.getElementById('pointer').style.transform = 'translate(' + x + 'px, ' + y + 'px)';
          document.querySelector('.dock').dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true }));
          await passTime(${FRAME});
        };
        return 1`);
      await desktop(page, id);
      await icons(page, ['This PC', 'Brave', 'Discord', ['Games', 'Steam', 'Discord'], 'Steam', 'Premiere', ['Workshop', 'Visual Studio Code', 'Notepad++', 'Ghidra', 'MobaXterm'],
        'Visual Studio Code', 'Notepad++', 'Everything', 'Ghidra', 'MobaXterm'], { theme: id, hover: 'wave', hoverScale: 1.45, showNames: false, edgeMargin: 74 - padY });
      await wait(800);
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
        const mixed = await mixer.eval(`
          const [a, b] = await Promise.all(${JSON.stringify([before[i], frames[i]])}.map(async (d) => createImageBitmap(await (await fetch('data:image/png;base64,' + d)).blob())));
          const canvas = new OffscreenCanvas(a.width, a.height), c = canvas.getContext('2d');
          c.drawImage(a, 0, 0);
          c.globalAlpha = ${(i + 1) / FADE};
          c.drawImage(b, 0, 0);
          const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/webp', quality: ${i === FADE - 1 ? 0.9 : 0.72} })).arrayBuffer());
          return bytes.toBase64()`);
        film.push({ ...at(whole), data: Buffer.from(mixed, 'base64') });
      }
      for (const data of frames.slice(FADE, -FADE)) film.push({ ...at(band), data: Buffer.from(data, 'base64') });
    }
    save('hero', animatedWebp(WIDTH * sharp, height * sharp, film));
  },

  /** Every look that comes with the dock, at the size it has on the desktop, and one skin made in Photoshop. */
  async looks(browser) {
    const height = 190, skin = 'v1-dock-jay-pink', page = await open(browser, 500, height);
    const looks = await page.eval(`return hostThemes.filter((t) => t.builtIn || t.id === '${skin}').map((t) => [t.id, t.padY ?? 23])`);
    for (const [id, padY] of looks) {
      await desktop(page, moods[id] ? id : 'blue-pink');
      await icons(page, SIX, { theme: id, edgeMargin: Math.round((height - 52 - 2 * padY) / 2) });
      await wait(1100);
      save(`look-${id === skin ? 'photoshop' : id}`, await picture(page));
    }
  },

  async folder(browser) {
    const page = await open(browser, WIDTH, 500);
    await desktop(page, 'liquid-glass');
    await icons(page, ['This PC', 'Brave', 'Discord', ['Workshop', 'Visual Studio Code', 'Notepad++', 'Premiere', 'Ghidra', 'MobaXterm', 'Everything', 'x32dbg'],
      ['Games', 'Steam', 'GunzLauncher'], 'RustDesk'], { theme: 'liquid-glass', edgeMargin: 34 });
    await wait(700);
    const at = await page.eval(`const r = document.querySelector('.dock [data-id="Workshop"] .plate').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }`);
    await page.click(at.x, at.y);
    await page.leave();
    await wait(900);
    save('folder', await picture(page));
  },

  /** Style Studio above a dock that wears the look being made: the one the README explains. */
  async studio(browser) {
    const size = { width: 1000, height: 592 }, shown = 0.86, themes = JSON.stringify(toxic);
    const studio = await open(browser, size.width, size.height, 'studio.html', SHARP * shown);
    await desktop(studio, 'toxic');
    await icons(studio, TEN, { theme: 'toxic' });
    await studio.eval(`
      document.getElementById('desktop').style.display = 'none';
      emitHost('themes', [...hostThemes.filter((t) => t.builtIn).slice(0, 5), ${themes}]);
      return 1`);
    await wait(1200);
    await studio.eval(`document.querySelector('.looks').scrollTop = 1e4; return 1`);
    await wait(600);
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
    await wait(1200);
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
      await wait(700);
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
};

const wanted = process.argv.slice(2);
const [stopServer, browser] = await Promise.all([startServer(), startBrowser(WIDTH, 460)]);
try {
  for (const [name, take] of Object.entries(pictures)) if (!wanted.length || wanted.includes(name)) await take(browser);
} finally {
  await browser.close();
  stopServer();
}
