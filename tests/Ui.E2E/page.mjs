// Drives a page over the DevTools protocol: a private headless Edge, or a WebView2 that listens on a port.
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const pictures = resolve(import.meta.dirname, '../../artifacts/ui');
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function findPage(port, address = '') {
  for (let i = 0; i < 100; i++) {
    try {
      const target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page' && t.url.includes(address));
      if (target) return target.webSocketDebuggerUrl;
    } catch {}
    await wait(100);
  }
  throw new Error('No page to attach to');
}

/** Connects to a page that is already open, for example the one inside the running dock. */
export const attach = async (port, address) => connect(await findPage(port, address));

async function connect(address) {
  const socket = new WebSocket(address);
  await new Promise((r, j) => { socket.onopen = r; socket.onerror = j; });
  let next = 1;
  const waiting = new Map(), problems = [], listeners = [];
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.j(new Error(m.error.message)) : w.r(m.result); return; }
    if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) problems.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
    listeners.forEach((l) => l(m));
  };
  // What closes a page or the browser may take the connection with it before its answer gets here.
  socket.onclose = () => waiting.forEach((w) => w.closes && w.r());
  const send = (method, params = {}) => new Promise((r, j) => { const id = next++; waiting.set(id, { r, j, closes: method.endsWith('.close') }); socket.send(JSON.stringify({ id, method, params })); });
  await Promise.all([send('Page.enable'), send('Runtime.enable')]);

  let at = { x: 0, y: 0 }, held = 0;
  const mouse = (type, more = {}) => send('Input.dispatchMouseEvent', { type, ...at, buttons: held, ...more });
  const page = {
    send, problems, wait, close: () => socket.close(), listen: (l) => listeners.push(l),
    size: (width, height, scale = 1) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false }),
    go: async (url) => { const loaded = new Promise((r) => listeners.push((m) => m.method === 'Page.loadEventFired' && r())); await send('Page.navigate', { url }); await loaded; },
    eval: async (code) => {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression: `(async () => { ${code.includes('return') ? code : `return (${code})`} })()`, awaitPromise: true, returnByValue: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
    move: async (x, y, steps = 1) => {
      const from = { ...at };
      for (let i = 1; i <= steps; i++) { at = { x: from.x + ((x - from.x) * i) / steps, y: from.y + ((y - from.y) * i) / steps }; await mouse('mouseMoved'); if (steps > 1) await wait(12); }
    },
    leave: () => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: -10, y: -10, buttons: 0 }),
    /** "modifiers": 1 is Alt, 2 is Ctrl, 8 is Shift. */
    down: async (button = 'left', modifiers = 0) => { held = { left: 1, right: 2, middle: 4 }[button]; await mouse('mousePressed', { button, clickCount: 1, modifiers }); },
    up: async (button = 'left', modifiers = 0) => { held = 0; await mouse('mouseReleased', { button, clickCount: 1, modifiers }); },
    click: async (x, y, button = 'left', modifiers = 0) => { await page.move(x, y); await page.down(button, modifiers); await page.up(button, modifiers); },
    key: async (key, code = key, keyCode = 0, modifiers = 0) => {
      const e = { key, code, windowsVirtualKeyCode: keyCode, modifiers };
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...e });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...e });
    },
    type: (text) => send('Input.insertText', { text }),
    shot: async (file, clip) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { scale: 1, ...clip } } : {}) });
      const path = resolve(pictures, file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, Buffer.from(data, 'base64'));
      return path;
    },
  };
  return page;
}

/** Where the browsers keep their things: beside the project, because the drive with the temp folder is often full. */
const profiles = resolve(import.meta.dirname, '../../.scratch/browsers');

/** Removes what earlier browsers left behind because Windows still had it open. */
function tidyUp() {
  mkdirSync(profiles, { recursive: true });
  for (const name of readdirSync(profiles)) {
    const old = join(profiles, name);
    try { if (Date.now() - statSync(old).mtimeMs > 3_600_000) rmSync(old, { recursive: true, force: true }); } catch {}
  }
}

/** Starts a private headless Edge. "open" gives a new tab each time. */
export async function startBrowser(width, height) {
  tidyUp();
  const port = 9300 + Math.floor(Math.random() * 500), profile = join(profiles, String(port));
  const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update',
    `--window-size=${width},${height}`, 'about:blank',
  ], { stdio: 'ignore' });
  await findPage(port);
  const open = async (url) => {
    const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
    const page = await connect(target.webSocketDebuggerUrl);
    await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await page.size(width, height);
    await page.go(url);
    return page;
  };
  const close = async () => {
    const gone = new Promise((r) => { edge.once('exit', r); setTimeout(r, 3000); });
    try { await (await connect(await findPage(port))).send('Browser.close'); } catch {}
    await gone;
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  };
  return { open, close };
}
