import { host } from '../bridge/host';
import { layoutBar } from '../dock/layout';
import type { Config } from '../model/config';
import { saveConfig, setState, useStore } from '../model/store';
import { reach } from '../theme/theme';
import { Card, Choice, Confirm, Range, Toggle } from './Controls';
import { useLook } from './editor';

/** Everything about the dock that has nothing to do with how it looks. */
export function DockSettings() {
  const config = useStore((s) => s.config), autostart = useStore((s) => s.autostart);
  const look = useLook();
  const set = <K extends keyof Config>(key: K) => (value: Config[K]) => saveConfig({ [key]: value });

  const wide = config.items.length * (config.plateSize + config.gap);
  const { size } = layoutBar(config.items.length, config, look, { width: screen.availWidth, height: 680, side: reach(look).side });

  return (
    <div className="columns">
      <div>
        <Card title="Position">
          <Choice label="Where" value={config.edge} options={[['bottom', 'Bottom of the screen'], ['top', 'Top of the screen']]} onChange={set('edge')} />
          <Range label="Distance from the edge" value={config.edgeMargin} min={0} max={200} step={1} unit="px" onChange={set('edgeMargin')} />
          <Choice label="Layer" value={config.layer} options={[['desktop', 'On the desktop, behind windows'], ['top', 'Always on top']]} onChange={set('layer')} />
        </Card>
        <Card title="Size" note={size < config.plateSize ? `Your ${config.items.length} icons need more room than the screen has, so they are drawn at ${size} px. A few folders would help.` : undefined}>
          <Range label="Icons" value={config.plateSize} min={28} max={96} step={1} unit="px" onChange={set('plateSize')} />
          <Range label="Space between them" value={config.gap} min={0} max={36} step={1} unit="px" onChange={set('gap')} />
        </Card>
        <Card title="Under the mouse">
          <Choice label="Icons" value={config.hover} options={[['pop', 'Pop up'], ['wave', 'Wave'], ['none', 'Stay put']]} onChange={set('hover')} />
          {config.hover !== 'none' && <Range label="How much larger" value={config.hoverScale} min={1} max={2} step={0.01} unit="%" onChange={set('hoverScale')} />}
          <Toggle label="Show names" value={config.showNames} onChange={set('showNames')} />
        </Card>
      </div>
      <div>
        <Card title="Extras">
          <Toggle label="Moving effects" hint="Breathing, plasma, embers and the like. They rest while a window covers the dock." value={config.effects} onChange={set('effects')} />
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
            {wide === 0
              ? <button className="button" onClick={() => void host.call('app.importV1')}>Bring over w0rmerDock 1…</button>
              : <Confirm label="Bring over w0rmerDock 1…" question={`Replace the ${config.items.length} icons on the dock?`} yes="Choose its settings…" onYes={() => void host.call('app.importV1')} />}
          </div>
        </Card>
      </div>
    </div>
  );
}
