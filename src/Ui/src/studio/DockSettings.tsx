import { host } from '../bridge/host';
import { measure } from '../dock/geometry';
import { guestsOf } from '../dock/guests';
import { DESIGN_SIZE, LARGEST, scaleOf, SMALLEST } from '../dock/layout';
import { hoverModes, withoutDividers, type Config } from '../model/config';
import { saveConfig, setState, useStore, useWorn } from '../model/store';
import { onDock } from '../open/bars';
import { useListed } from '../open/listed';
import { Programs } from '../open/Programs';
import { dividers, hoverLights } from '../theme/theme';
import { TopSettings } from '../top/TopSettings';
import { Card, Choice, Confirm, Keys, Range, Toggle } from './Controls';
import { useLook } from './editor';

/** Everything about the dock that has nothing to do with how it looks. */
export function DockSettings() {
  const config = useStore((s) => s.config), autostart = useStore((s) => s.autostart);
  const searchTaken = useStore((s) => s.hotkeysTaken.includes('search')), notesTaken = useStore((s) => s.hotkeysTaken.includes('notes'));
  const look = useWorn(useLook());
  const set = <K extends keyof Config>(key: K) => (value: Config[K]) => saveConfig({ [key]: value });

  const icons = withoutDividers(config.items).length;
  const guests = guestsOf({ open: useListed(false), config }); // the list below asks for it
  const { size } = measure(config, look, { folder: null, drag: null }, { width: screen.availWidth, height: 680 }, guests).bar;

  return (
    <div className="columns">
      <div>
        <Card title="Position">
          <Choice label="Where" value={config.edge} options={[['bottom', 'Bottom of the screen'], ['top', 'Top of the screen']]} onChange={set('edge')} />
          <Range label="Distance from the edge" value={config.edgeMargin} min={0} max={200} step={1} unit="px" onChange={set('edgeMargin')} />
          <Toggle label="Hide until needed" hint="Leaves a thin line at the edge. Rest the mouse on it, or drag a file onto it, and the dock comes back" value={config.autoHide} onChange={set('autoHide')} />
          {!config.autoHide && <Choice label="Layer" value={config.layer} options={[['desktop', 'On the desktop, behind windows'], ['top', 'Always on top']]} onChange={set('layer')} />}
        </Card>
        <Card title="Size" note={size < config.plateSize ? `Your ${icons} icons need more room than the screen has, so the dock is drawn at ${Math.round(scaleOf(size) * 100)} %. A few folders would help.` : undefined}>
          <Range label="Dock size" hint="Or hold Ctrl and turn the mouse wheel over the dock" value={scaleOf(config.plateSize)} min={SMALLEST / DESIGN_SIZE} max={LARGEST / DESIGN_SIZE}
            step={1 / DESIGN_SIZE} unit="%" onChange={(to) => saveConfig({ plateSize: Math.round(to * DESIGN_SIZE) })} />
          <Range label="Space between icons" value={config.gap} min={0} max={36} step={1} unit="px" onChange={set('gap')} />
        </Card>
        <Card title="Hover effects">
          <Choice label="Movement" value={config.hover} options={hoverModes} onChange={set('hover')} />
          {config.hover !== 'none' && <Range label="How much" value={config.hoverScale} min={1} max={2} step={0.01} unit="%" onChange={set('hoverScale')} />}
          <Choice label="Light on the icon" value={config.hoverLight} options={[['look', 'As in the look'], ...hoverLights]} onChange={set('hoverLight')} />
          <Toggle label="Show names" value={config.showNames} onChange={set('showNames')} />
        </Card>
        <Card title="Dividers" note="Right-click the dock to put one between your icons, or to sort them into groups. A divider can be dragged like an icon.">
          <Choice label="What they look like" value={config.divider} options={[['look', 'As in the look'], ...dividers]} onChange={set('divider')} />
        </Card>
        <Card title="Open windows" note="While a program you switch on here has a window open, its icon shows at the end of the dock, unless it has one there already.">
          <Programs bar={onDock} />
        </Card>
        <TopSettings />
      </div>
      <div>
        <Card title="Animations" note="Lightning, running lights, embers and all else that moves by itself. It rests while a window covers the dock.">
          <Range label="Intensity" hint="Weaker and slower the further down; at 0 % the dock is a still picture" value={config.animations} min={0} max={1} step={0.05} unit="%" onChange={set('animations')} />
        </Card>
        <Card title="Apps">
          <Toggle label="Show which ones are open" hint="With a dot. A click then brings the app to the front instead of opening it once more" value={config.showRunning} onChange={set('showRunning')} />
          <Keys label="Search" hint={searchTaken ? 'Another program already uses these keys' : 'Finds any app on your docks and in the Start menu'} value={config.searchHotkey} onChange={set('searchHotkey')} />
          <Keys label="Notes" hint={notesTaken ? 'Another program already uses these keys' : 'Opens your notes from anywhere, and puts them away again'} value={config.notesHotkey} onChange={set('notesHotkey')} />
        </Card>
        <Card title="Extras">
          <Toggle label="System info" hint="Free space, graphics card and processor beside the bar" value={config.showSystemInfo} onChange={set('showSystemInfo')} />
          <Toggle label="Start with Windows" value={autostart} onChange={(on) => { setState({ autostart: on }); void host.call('app.autostart', { on }); }} />
        </Card>
        <Card title="Folders with icons" note="Where the icon picker looks. Nothing is copied until you pick an icon.">
          {config.iconFolders.map((folder) => (
            <div key={folder} className="path">
              <em title={folder}>{folder}</em>
              <button className="link" onClick={() => saveConfig({ iconFolders: config.iconFolders.filter((f) => f !== folder) })}>Remove</button>
            </div>
          ))}
          <div className="buttons"><button className="button" onClick={() => void host.call('library.addFolder')}>Add a folder…</button></div>
        </Card>
        <Card title="Your things" note="Icons, looks and settings are kept in one folder next to the program. Copy that folder to take the dock along.">
          <div className="buttons">
            <button className="button" onClick={() => void host.call('app.openData')}>Open the folder</button>
            {icons === 0
              ? <button className="button" onClick={() => void host.call('app.importV1')}>Bring over w0rmerDock 1…</button>
              : <Confirm label="Bring over w0rmerDock 1…" question={`Replace the ${icons} icons on the dock?`} yes="Choose its settings…" onYes={() => void host.call('app.importV1')} />}
          </div>
        </Card>
      </div>
    </div>
  );
}
