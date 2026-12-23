import type { CSSProperties } from 'react';
import type { IconShape } from '../model/config';
import { rgb } from '../surface/renderer';
import type { Theme } from '../theme/theme';
import './plate.css';

const brightness = (hex: string) => {
  const [r, g, b] = rgb(hex);
  return r * 0.299 + g * 0.587 + b * 0.114;
};

/** What everything drawn with HTML (plates, names, menus) needs to know about the look. */
export function themeStyle(t: Theme): CSSProperties {
  // Menus stay dark and readable even when the bar itself is bright or made of glass.
  const card = t.material === 'glass' || t.skin || brightness(t.fillTop) > 0.35 ? '#16181d' : t.fillTop;
  const picture = (name: string) => (name ? `url("themes/${t.id}/${encodeURIComponent(name)}")` : 'none');
  return {
    '--accent': t.accent,
    '--accent2': t.accent2,
    '--text': t.textColor,
    '--font': `"${t.font}"`,
    '--card': card,
    '--corner': { round: 'round', squircle: 'squircle', cut: 'bevel' }[t.shape],
    '--plate': t.plateColor,
    '--plate-radius': `${t.plateRadius * 100}%`,
    '--plate-edge': t.plateEdge,
    '--gloss': t.gloss,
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
  shape?: IconShape;
  /** Drawn instead of a single icon: a folder's little grid. */
  children?: React.ReactNode;
}

/** The three layers that make every app match: back plate, icon, gloss. */
export function Plate({ theme, icon, shape, children }: Props) {
  const scale = iconScale(theme, shape);
  return (
    <div className={`plate plate-${theme.plate}`}>
      <div className="plate-back" />
      {children ?? (icon
        ? <img className={scale === 1 ? 'plate-icon full' : 'plate-icon'} style={{ width: `${scale * 100}%`, height: `${scale * 100}%` }}
            src={`icons/${encodeURIComponent(icon)}`} alt="" draggable={false} />
        : <div className="plate-blank">?</div>)}
      <div className="plate-gloss" />
    </div>
  );
}
