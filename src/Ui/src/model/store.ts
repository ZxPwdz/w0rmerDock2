import { useMemo } from 'react';
import { host, type Snapshot, type SystemReading } from '../bridge/host';
import type { Wallpaper } from '../surface/renderer';
import { calmed, completeTheme, type Theme } from '../theme/theme';
import type { Config, Item } from './config';
import { createStore } from './createStore';

interface State extends Omit<Snapshot, 'themes'> {
  themes: Theme[];
  /** A look being tried out in Style Studio or the menu, not chosen yet. */
  preview: Theme | null;
  wallpaper: Wallpaper | null;
  system: SystemReading | null;
}

/** What the program and both pages agree on. startStore fills it before anything is drawn. */
export const { get: getState, set: setState, use: useStore } = createStore<State>({} as State);

/** The look on screen. */
export const themeOf = (s: State): Theme =>
  s.preview ?? s.themes.find((t) => t.id === s.config.theme) ?? s.themes.find((t) => t.id === 'classic-red') ?? s.themes[0];

/** A look the way this dock wears it: with the light and the dividers chosen for its icons, and its animations as strong as wished. */
const wear = (look: Theme, light: Config['hoverLight'], divider: Config['divider'], animations: number) =>
  calmed(light === 'look' && divider === 'look' ? look
    : { ...look, ...(light !== 'look' && { hoverLight: light }), ...(divider !== 'look' && { divider }) }, animations);

export const wornBy = (s: State): Theme => wear(themeOf(s), s.config.hoverLight, s.config.divider, s.config.animations);

export function useWorn(look: Theme): Theme {
  const light = useStore((s) => s.config.hoverLight), divider = useStore((s) => s.config.divider), animations = useStore((s) => s.config.animations);
  return useMemo(() => wear(look, light, divider, animations), [look, light, divider, animations]);
}

export function saveConfig(patch: Partial<Config>) {
  setState({ config: { ...getState().config, ...patch } });
  void host.call('config.save', { patch });
}

export const saveItems = (items: Item[]) => saveConfig({ items });

async function loadWallpaper(url: string | undefined) {
  if (!url) return setState({ wallpaper: null });
  const image = new Image();
  image.src = url;
  await image.decode();
  setState({ wallpaper: { image, width: image.naturalWidth / devicePixelRatio, height: image.naturalHeight / devicePixelRatio } });
}

let wallpaperWanted = false;

/** Glass needs to see the wallpaper. Everything else does without, so it is only fetched when asked for. */
export function wantWallpaper() {
  if (wallpaperWanted) return;
  wallpaperWanted = true;
  void host.call('wallpaper.get').then(loadWallpaper);
}

export async function startStore() {
  const { themes, ...rest } = await host.call('init');
  setState({ ...rest, themes: themes.map(completeTheme), preview: null, wallpaper: null, system: null });
  host.on('config', (config) => setState({ config }));
  host.on('themes', (list) => setState({ themes: list.map(completeTheme) }));
  host.on('preview', (theme) => setState({ preview: theme ? completeTheme(theme) : null }));
  host.on('state', (change) => setState(change));
  host.on('open', (open) => setState({ open }));
  host.on('wallpaper', (url) => void loadWallpaper(url));
  host.on('system', (system) => setState({ system: system ?? null }));
}
