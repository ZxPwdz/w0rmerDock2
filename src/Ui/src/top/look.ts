import { deskLook } from '../desk/look';
import type { getState } from '../model/store';
import { themeOf } from '../model/store';
import type { Theme } from '../theme/theme';
import { GAP } from './layout';

/** How large the details of a look are on a bar this slim. */
export const SCALE = 0.5;

/**
 * The look on a slim bar. Its light must not reach further than the strip that windows keep free for it, or it would lie over
 * them. Small text has to be read on it, so patterns stay in the background, and glass is frosted.
 */
export const topLook = (t: Theme): Theme => {
  const look = deskLook(t);
  return {
    ...look, glow: Math.min(look.glow, GAP / SCALE), shadow: 0, brackets: 0, ends: 'none', patternStrength: look.patternStrength * 0.55,
    ...(look.material === 'glass' && { blur: Math.max(look.blur, 24), fillOpacity: Math.max(look.fillOpacity, 0.3) }),
  };
};

/** The one chosen for the bar, also while it is being changed in Style Studio, or else the dock's. */
export const chosenFor = (s: ReturnType<typeof getState>): Theme => {
  const { theme } = s.config.top;
  return (theme && (s.preview?.id === theme ? s.preview : s.themes.find((t) => t.id === theme))) || themeOf(s);
};
