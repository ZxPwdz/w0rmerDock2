// The dock's look for things that stand still on the desktop: their frame, and ink that can be read on it.
import type { CSSProperties } from 'react';
import { rgb } from '../surface/renderer';
import { calmed, panelLook, type Theme } from '../theme/theme';

export const luma = (r: number, g: number, b: number) => r * 0.299 + g * 0.587 + b * 0.114;
const brightness = (hex: string) => luma(...(rgb(hex) as [number, number, number]));

/** As much of "to" as it takes to get from one brightness to another, but at least this share. */
const share = (from: number, to: number, wished: number, least: number) => Math.min(1, Math.max(least, (wished - from) / (to - from || 1)));
const mix = (a: string, b: string, part: number) => {
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x.map((n, i) => Math.round((n + (y[i] - n) * part) * 255).toString(16).padStart(2, '0')).join('')}`;
};

/** The frame is a still picture, and its corners leave room for what stands in them. */
export function deskLook(t: Theme): Theme {
  const look = panelLook(calmed(t, 0));
  return { ...look, rivets: 0, radius: Math.min(look.radius, look.shape === 'cut' ? 18 : 28) };
}

/**
 * Whether text on this body has to be dark. Glass is as bright as the wallpaper behind it, so there it depends on how the
 * frame came out. "before" is what it was until now, so that glass which is moved along the limit does not flicker.
 */
export const isBright = (look: Theme, painted: number, before = false) =>
  (look.material === 'glass' ? painted > (before ? 0.52 : 0.58) : (brightness(look.fillTop) + brightness(look.fillBottom)) / 2 > 0.55);

const DARK = '#17181c', WHITE = '#ffffff';

/** The colours of what is written on it. Without a frame ("bare"), straight on the wallpaper, it is always bright. */
export function inkOn(look: Theme, dark: boolean, bare = false): CSSProperties {
  const { accent, textColor } = look, bright = brightness(accent), wished = brightness(textColor);
  // Text in the accent is made darker or brighter until it stands out, most of all where the ground may be anything.
  const tint = dark ? mix(accent, DARK, share(bright, brightness(DARK), 0.36, 0.2)) : mix(accent, WHITE, share(bright, 1, bare ? 0.7 : 0.52, 0.38));
  // What is filled with it has the accent itself, unless that could not be told from the ground at all.
  const fill = (dark ? bright > 0.6 : bright < 0.2) ? tint : accent;
  return {
    '--ink': (dark ? wished < 0.4 : wished > 0.6) ? textColor : dark ? DARK : WHITE,
    '--shade': dark ? WHITE : '#000000',
    '--tint': tint,
    '--fill': fill,
    '--on-fill': brightness(fill) > 0.6 ? DARK : WHITE,
  } as CSSProperties;
}
