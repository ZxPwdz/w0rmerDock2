import { memo, useCallback } from 'react';
import type { Item } from '../model/config';
import { ItemIcon } from '../plate/FolderIcon';
import type { Theme } from '../theme/theme';
import type { BarEngine } from './engine';

interface Props {
  item: Item;
  theme: Theme;
  size: number;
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
}

export const Tile = memo(function Tile({ item, theme, size, engine, missing, held, entering, ready, open }: Props) {
  const attach = useCallback((element: HTMLElement | null) => engine.attach(item.id, element), [engine, item.id]);
  return (
    <div ref={attach} className="tile" style={{ width: size, height: size }} data-id={item.id}
      data-held={held || undefined} data-entering={entering || undefined} data-ready={ready || undefined} data-open={open || undefined} data-missing={missing || undefined}>
      <div className="tile-face"><ItemIcon theme={theme} item={item} /></div>
    </div>
  );
});
