import type { Item } from '../model/config';
import type { Theme } from '../theme/theme';
import { DividerMark } from './DividerMark';
import { Plate } from './Plate';
import { WidgetIcon } from './WidgetIcon';

/** A folder on the bar: its own icon if it has one, otherwise a little grid of what is inside. */
export function FolderIcon({ theme, folder }: { theme: Theme; folder: Item }) {
  if (folder.icon) return <Plate theme={theme} icon={folder.icon} shape={folder.iconShape} />;
  const inside = folder.items ?? [], columns = inside.length > 4 ? 3 : 2;
  return (
    <Plate theme={theme}>
      <div className="folder-grid" style={{ gridTemplateColumns: `repeat(${columns}, 1fr)`, gridTemplateRows: `repeat(${columns}, 1fr)` }}>
        {inside.slice(0, columns * columns).map((item) => (
          <div key={item.id}>
            {item.icon && <img src={`icons/${encodeURIComponent(item.icon)}`} alt="" draggable={false} />}
          </div>
        ))}
      </div>
    </Plate>
  );
}

export const ItemIcon = ({ theme, item }: { theme: Theme; item: Item }) =>
  item.kind === 'folder' ? <FolderIcon theme={theme} folder={item} />
  : item.kind === 'widget' ? <WidgetIcon theme={theme} item={item} />
  : item.kind === 'divider' ? <DividerMark kind={theme.divider} />
  : item.picture?.startsWith('+') ? <Plate theme={theme}><b className="plate-count">{item.picture}</b></Plate>
  : <Plate theme={theme} icon={item.icon} src={item.picture} shape={item.iconShape} />;
