import { memo, useCallback, type CSSProperties } from 'react';
import type { Item } from '../model/config';
import { useStore } from '../model/store';
import { ItemIcon } from '../plate/FolderIcon';
import { Light } from '../plate/Light';
import { dividerStyle } from '../plate/Plate';
import type { Theme } from '../theme/theme';
import type { BarEngine } from './engine';
import { marksOf } from './guests';
import { gaugeStyle } from './layout';
import { ui } from './ui';

interface Props {
  item: Item;
  theme: Theme;
  width: number;
  size: number;
  /** Colour of its edge, where that isn't simply the accent. */
  edge?: string;
  /** Only for a divider: where on the bar it stands, from 0 at the left end to 1 at the right. */
  place?: number;
  engine: BarEngine;
  missing: boolean;
  /** Being dragged. */
  held: boolean;
  /** Letting go now would put it into the icon below. */
  entering: boolean;
  /** Something is about to be dropped into it. */
  ready: boolean;
  /** Its panel is open. */
  open: boolean;
  /** Has a window open, or holds an app that has. */
  running: boolean;
  /** Being started, inside a portal. */
  launched: boolean;
}

export const Tile = memo(function Tile({ item, theme, width, size, edge, place, engine, missing, held, entering, ready, open, running, launched }: Props) {
  const lit = ui.use((s) => s.hovered === item.id);
  const [state, windows] = useStore((s) => (item.kind === 'open' ? marksOf(s.open, item.id) : ' 0')).split(' ');
  const attach = useCallback((element: HTMLElement | null) => engine.attach(item.id, element), [engine, item.id]);
  if (place !== undefined) return (
    <div ref={attach} className="tile" style={{ width, height: size, ...dividerStyle(theme, place) }} data-id={item.id} data-divider data-held={held || undefined}>
      <ItemIcon theme={theme} item={item} />
    </div>
  );
  return (
    <div ref={attach} className="tile" style={{ width, height: size, ...(edge && { '--edge': edge }) } as CSSProperties} data-id={item.id} data-gauge={gaugeStyle(theme, item)} data-lit={(lit && !launched) || undefined}
      data-held={held || undefined} data-entering={entering || undefined} data-ready={ready || undefined} data-open={open || undefined} data-running={running || item.kind === 'open' || undefined} data-state={state || undefined} data-missing={missing || undefined} data-launched={launched || undefined}>
      <Light kind={theme.hoverLight} />
      <div className="tile-face"><ItemIcon theme={theme} item={item} /></div>
      {Number(windows) > 1 && <b className="tile-count">{windows}</b>}
    </div>
  );
});
