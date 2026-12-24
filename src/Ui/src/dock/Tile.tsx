import { memo, useCallback, type CSSProperties } from 'react';
import type { Item } from '../model/config';
import { ItemIcon } from '../plate/FolderIcon';
import { Light } from '../plate/Light';
import type { Theme } from '../theme/theme';
import type { BarEngine } from './engine';
import { ui } from './ui';

interface Props {
  item: Item;
  theme: Theme;
  size: number;
  /** Colour of its edge, where that isn't simply the accent. */
  edge?: string;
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
}

export const Tile = memo(function Tile({ item, theme, size, edge, engine, missing, held, entering, ready, open, running }: Props) {
  const lit = ui.use((s) => s.hovered === item.id);
  const attach = useCallback((element: HTMLElement | null) => engine.attach(item.id, element), [engine, item.id]);
  return (
    <div ref={attach} className="tile" style={{ width: size, height: size, ...(edge && { '--edge': edge }) } as CSSProperties} data-id={item.id} data-lit={lit || undefined}
      data-held={held || undefined} data-entering={entering || undefined} data-ready={ready || undefined} data-open={open || undefined} data-running={running || undefined} data-missing={missing || undefined}>
      <Light kind={theme.hoverLight} />
      <div className="tile-face"><ItemIcon theme={theme} item={item} /></div>
    </div>
  );
});
