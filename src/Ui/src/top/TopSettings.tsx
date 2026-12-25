import { useStore } from '../model/store';
import { onTop } from '../open/bars';
import { Programs } from '../open/Programs';
import { Card, Pick, Toggle } from '../studio/Controls';
import { lookGroups } from '../theme/theme';
import { change } from './entries';

/** The bar at the top of the screen, for Style Studio. */
export function TopSettings() {
  const { on, theme, narrow, autoHide } = useStore((s) => s.config.top), themes = useStore((s) => s.themes);
  const looks = lookGroups(themes).map(({ title, looks }) => ({ title, options: looks.map((t) => [t.id, t.name] as const) }));
  return (
    <Card title="Bar at the top of the screen">
      <Toggle label="Show it" hint="A slim bar with a button for each open window. Other windows keep below it" value={on} onChange={(on) => change({ on })} />
      {on && (
        <>
          <Pick label="Look" value={themes.some((t) => t.id === theme) ? theme : ''} groups={[{ options: [['', 'As the dock']] }, ...looks]} onChange={(theme) => change({ theme })} />
          <Toggle label="Only as wide as needed" value={narrow} onChange={(narrow) => change({ narrow })} />
          <Toggle label="Hide until needed" hint="Leaves a short line in the middle of the edge. Rest the mouse on it, and the bar comes back" value={autoHide} onChange={(autoHide) => change({ autoHide })} />
          <p className="note">What shows on it while it has a window open:</p>
          <Programs bar={onTop} />
        </>
      )}
    </Card>
  );
}
