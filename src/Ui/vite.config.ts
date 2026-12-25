import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** What the dock shows in a browser when there is no real one to borrow the icons from, and in the tests ("?plain"). */
const plain = {
  theme: 'classic-red', edge: 'bottom', edgeMargin: 40, layer: 'desktop', plateSize: 52, gap: 10, hover: 'pop', hoverScale: 1.2,
  showNames: true, showSystemInfo: false, notesHotkey: 'Ctrl+Alt+N', desk: [], deskLocked: false, iconFolders: [] as string[],
  items: ['Browser', 'Mail', 'Music', 'Photos', 'Notes', 'Games'].map((name) => ({ id: name.toLowerCase(), kind: 'app', name, target: `C:\\${name}.exe` })),
};

/**
 * Lets "npm run dev" show the dock in a normal browser. Stands in for the program, with the icons and settings of the
 * dock in dist/w0rmerDock2, or the ones in "settings" while nothing is built yet. Those are only read: changes made in
 * the browser last until a reload.
 */
function devData(): Plugin {
  const root = resolve(import.meta.dirname, '../..');
  const built = join(root, 'dist/w0rmerDock2/data');
  const data = existsSync(join(built, 'dock.json')) ? built : join(root, 'settings');
  const read = (file: string) => (existsSync(file) ? readFileSync(file) : null);
  const json = (value: unknown) => Buffer.from(JSON.stringify(value));

  const config = (): typeof plain => JSON.parse(String(read(join(data, 'dock.json')) ?? JSON.stringify(plain)));
  const fromLibrary = (file: string) => (config().iconFolders.some((f) => resolve(file).startsWith(resolve(f) + sep)) ? read(file) : null);
  const library = () => config().iconFolders.filter((folder) => existsSync(folder)).flatMap((folder) =>
    readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.png') && !/(^|[\\/])(dock|icon_)/.test(f)).map((f) => ({
      path: join(folder, f), name: f.split(/[\\/]/).at(-1)!.slice(0, -4), group: f.split(/[\\/]/).slice(0, -1).join('/'),
    })));

  const builtIn = () => readdirSync(join(root, 'themes')).filter((f) => f.endsWith('.json')).sort()
    .map((f) => ({ ...JSON.parse(readFileSync(join(root, 'themes', f), 'utf8')), builtIn: true })).sort((a, b) => a.order - b.order);
  const own = () => (existsSync(join(data, 'themes')) ? readdirSync(join(data, 'themes')) : [])
    .map((id) => ({ ...JSON.parse(readFileSync(join(data, 'themes', id, 'theme.json'), 'utf8')), id }));

  /** Where the program would ask Windows for an icon: one from the library by that name, or else a tile with the first letter. */
  let byName: Map<string, string> | undefined;
  const iconOf = (file: string): Buffer => {
    byName ??= new Map(library().map((i) => [i.name.toLowerCase(), i.path]));
    const name = file.split(/[\\/]/).at(-1)!.replace(/\.\w+$/, ''), same = byName.get(name.toLowerCase());
    const hue = [...name].reduce((sum, c) => sum + c.charCodeAt(0) * 37, 0) % 360;
    return (same && read(same)) || Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="13" fill="hsl(${hue} 52% 42%)"/>`
      + `<text x="32" y="44" fill="#fff" font-family="Segoe UI" font-size="34" font-weight="700" text-anchor="middle">${name[0].toUpperCase()}</text></svg>`);
  };

  const find = (path: string, query: string): Buffer | null => {
    const parts = path.split('/').filter(Boolean).map(decodeURIComponent), last = parts.at(-1) ?? '';
    if (path === '/dev/config') return json(query === 'plain' ? plain : config());
    if (path === '/dev/themes') return json(query === 'plain' ? builtIn() : [...builtIn(), ...own()]);
    if (path === '/dev/library') return json(library());
    if (path === '/apps') return iconOf(decodeURIComponent(query));
    if (parts[0] === 'live' && parts.length === 3) return iconOf(last);
    if (path === '/library') return fromLibrary(decodeURIComponent(query));
    if (path === '/wallpaper') return read(join(process.env.APPDATA ?? '', 'Microsoft/Windows/Themes/TranscodedWallpaper'));
    if (parts[0] === 'icons' && last.startsWith('library ')) return fromLibrary(last.slice(8)); // picked in the browser, see mock.ts
    if (parts.some((p) => /\.\.|[\\/]/.test(p))) return null;
    if (parts[0] === 'icons' && parts.length === 2) return read(join(data, 'icons', last));
    if (parts[0] === 'themes' && parts.length === 3) return read(join(data, ...parts));
    return null;
  };

  return {
    name: 'dev-data',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const [path, query = ''] = (request.url ?? '').split('?');
        const found = find(path, query);
        if (!found) return next();
        if (found.toString('latin1', 0, 4) === '<svg') response.setHeader('Content-Type', 'image/svg+xml');
        response.end(found);
      });
    },
  };
}

/** "DOCK_PORT=5201 npm run dev" is a second server that leaves the first alone: its pages stay as they were loaded. */
const own = process.env.DOCK_PORT;

export default defineConfig({
  base: './',
  cacheDir: own && `node_modules/.vite-${own}`,
  plugins: [react(), devData()],
  build: {
    outDir: '../Host/ui',
    emptyOutDir: true,
    target: 'chrome140',
    rolldownOptions: { input: { index: 'index.html', studio: 'studio.html', notes: 'notes.html', desk: 'desk.html', top: 'top.html' } },
  },
  server: { port: Number(own ?? 5199), strictPort: true, ...(own && { hmr: false }) },
});
