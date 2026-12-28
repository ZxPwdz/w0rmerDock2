import type { CSSProperties } from 'react';
import type { IconShape } from '../model/config';
import { rgb } from '../surface/renderer';
import { isFramed, type Theme } from '../theme/theme';
import './plate.css';

const brightness = (hex: string) => {
  const [r, g, b] = rgb(hex);
  return r * 0.299 + g * 0.587 + b * 0.114;
};

/** Turns a picture into shades of one colour, none of them so dark that the icon gets lost. */
function tint(colour: string, amount: number) {
  if (!amount) return ' '; // "none" could not stand beside other filters
  const light = [0.28, 0.48, 0.18], darkest = 0.34, keep = 1 - amount;
  const rows = rgb(colour).map((c, row) =>
    [...light.map((l, column) => l * c * amount + (row === column ? keep : 0)), 0, darkest * c * amount].map((n) => n.toFixed(3)).join(' '));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg"><filter id="t" color-interpolation-filters="sRGB"><feColorMatrix values="${rows.join(' ')} 0 0 0 1 0"/></filter></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}#t")`;
}

/** The colour so far on the way from the first accent to the second. */
function between(t: Theme, share: number) {
  const from = rgb(t.accent), to = rgb(t.accent2);
  return `rgb(${from.map((c, i) => Math.round((c + (to[i] - c) * share) * 255)).join(' ')})`;
}

/** The colour the bar has at a place on it, from 0 at the left end to 1 at the right, if its colours blend that way. */
function across(t: Theme, place: number) {
  const x = Math.max(0, Math.min(1, place));
  return between(t, x * x * (3 - 2 * x));
}

/** The colour for the edge of a plate at this place. Undefined where it is the accent anyway. */
export function edgeAt(t: Theme, place: number): string | undefined {
  if (!t.plateFlow || t.accent === t.accent2) return undefined;
  return t.accentFlow === 'down' ? between(t, 0.5) : across(t, place);
}

/** The colours of a divider at this place, which are always those of the bar there. */
export function dividerStyle(t: Theme, place: number): CSSProperties {
  const [upper, lower] = t.accentFlow === 'down' ? [t.accent, t.accent2] : [across(t, place), across(t, place)];
  return { '--upper': upper, '--lower': lower } as CSSProperties;
}

const corners = { round: 'round', squircle: 'squircle', cut: 'bevel' };

/** What everything drawn with HTML (plates, names, menus) needs to know about the look. */
export function themeStyle(t: Theme): CSSProperties {
  // Menus stay dark and readable even when the bar itself is bright or made of glass.
  const card = t.material === 'glass' || t.skin || brightness(t.fillTop) > 0.35 ? '#16181d' : t.fillTop;
  const picture = (name: string) => (name ? `url("themes/${t.id}/${encodeURIComponent(name)}")` : 'none');
  return {
    '--accent': t.accent,
    '--accent2': t.accent2,
    '--edge': t.accent,
    '--upper': t.accent,
    '--lower': t.accentFlow === 'down' ? t.accent2 : t.accent,
    '--text': t.textColor,
    '--font': `"${t.font}"`,
    '--card': card,
    '--corner': corners[t.shape],
    '--plate-corner': corners[t.plateShape === 'bar' ? t.shape : t.plateShape],
    '--plate': t.plateColor,
    '--plate-radius': `${t.plateRadius * 100}%`,
    '--plate-edge': t.plateEdge,
    '--gloss': t.gloss,
    '--light': t.hoverStrength,
    '--speed': t.speed,
    '--icon-filter': tint(t.accent, t.iconTint),
    ...(isFramed(t) && t.ends !== 'spear' && { '--badge': t.accent, '--badge-text': brightness(t.accent) > 0.6 ? '#121212' : '#fff' }),
    '--plate-back': picture(t.plateBack),
    '--plate-front': picture(t.plateFront),
  } as CSSProperties;
}

/** Full squares look bigger than circles and loose shapes of the same width, so each gets its own share of the plate. */
const share: Record<IconShape, number> = { tile: 0.84, round: 0.9, free: 0.92 };

export const iconScale = (theme: Theme, shape: IconShape = 'free') =>
  theme.fillTiles && shape === 'tile' && theme.plate !== 'none' ? 1 : Math.min(1, share[shape] * theme.iconSize);

interface Props {
  theme: Theme;
  icon?: string;
  /** An address, for a picture that is not one of the dock's own icons. */
  src?: string;
  shape?: IconShape;
  /** Drawn instead of a single icon: a folder's little grid. */
  children?: React.ReactNode;
}

/** The three layers that make every app match: back plate, icon, gloss. */
export function Plate({ theme, icon, src = icon && `icons/${encodeURIComponent(icon)}`, shape, children }: Props) {
  const scale = iconScale(theme, shape);
  return (
    <div className={`plate plate-${theme.plate}`}>
      <div className="plate-back" />
      {children ?? (src
        ? <img className={scale === 1 ? 'plate-icon full' : 'plate-icon'} style={{ width: `${scale * 100}%`, height: `${scale * 100}%` }}
            src={src} alt="" draggable={false} />
        : <div className="plate-blank">?</div>)}
      <div className="plate-gloss" />
    </div>
  );
}
