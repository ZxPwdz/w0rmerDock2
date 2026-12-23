import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * Lets "npm run dev" show the dock in a normal browser: stands in for the host and serves a data folder made by
 * running the real program once with "--data .scratch/dev-data".
 */
function devData(): Plugin {
  const root = resolve(import.meta.dirname, '../..');
  const data = join(root, '.scratch/dev-data');
  const read = (file: string) => (existsSync(file) ? readFileSync(file) : null);
  const json = (value: unknown) => Buffer.from(JSON.stringify(value));

  const builtIn = () => readdirSync(join(root, 'themes')).filter((f) => f.endsWith('.json')).sort()
    .map((f) => ({ ...JSON.parse(readFileSync(join(root, 'themes', f), 'utf8')), builtIn: true })).sort((a, b) => a.order - b.order);
  const own = () => (existsSync(join(data, 'themes')) ? readdirSync(join(data, 'themes')) : [])
    .map((id) => ({ ...JSON.parse(readFileSync(join(data, 'themes', id, 'theme.json'), 'utf8')), id }));

  const find = (path: string, query: string): Buffer | null => {
    const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
    if (path === '/dev/config') return read(join(data, 'dock.json'));
    if (path === '/dev/themes') return json([...builtIn(), ...own()]);
    if (path === '/dev/library') {
      const folder = 'C:/w0rmerdock_2/Resources';
      const files = existsSync(folder) ? readdirSync(folder, { recursive: true, encoding: 'utf8' }) : [];
      return json(files.filter((f) => f.endsWith('.png') && !/(^|[\\/])(dock|icon_)/.test(f)).map((f) => ({
        path: join(folder, f), name: f.split(/[\\/]/).at(-1)!.slice(0, -4), group: f.split(/[\\/]/).slice(0, -1).join('/'),
      })));
    }
    if (path === '/library') return read(decodeURIComponent(query));
    if (path === '/wallpaper') return read(join(data, 'wallpaper.jpg'));
    if (parts[0] === 'icons' && parts.length === 2) return read(parts[1].startsWith('library ') ? parts[1].slice(8) : join(data, 'icons', parts[1]));
    if (parts[0] === 'themes' && parts.length === 3) return read(join(data, 'themes', parts[1], parts[2]));
    return null;
  };

  return {
    name: 'dev-data',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const [path, query = ''] = (request.url ?? '').split('?');
        const found = find(path, query);
        if (found) response.end(found);
        else next();
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), devData()],
  build: {
    outDir: '../Host/ui',
    emptyOutDir: true,
    target: 'chrome140',
    rolldownOptions: { input: { index: 'index.html', studio: 'studio.html' } },
  },
  server: { port: 5199, strictPort: true },
});
