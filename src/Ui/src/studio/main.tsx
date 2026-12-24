import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { host } from '../bridge/host';
import { startStore, wantWallpaper } from '../model/store';
import { themeStyle } from '../plate/Plate';
import { DockSettings } from './DockSettings';
import { save, useLook } from './editor';
import { LookEditor } from './LookEditor';
import { Looks } from './Looks';
import './studio.css';

const tabs = [['look', 'Looks'], ['dock', 'Dock']] as const;

function Studio() {
  const [tab, setTab] = useState<'look' | 'dock'>('look');
  const [message, setMessage] = useState('');
  const look = useLook();
  useState(() => host.on('toast', (text) => setMessage(text ?? '')));

  return (
    <div className="studio" style={themeStyle(look)}>
      <nav>
        <div className="tabs" role="tablist">
          {tabs.map(([id, text]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{text}</button>)}
        </div>
        <Looks />
      </nav>
      <main key={tab}>{tab === 'look' ? <LookEditor /> : <DockSettings />}</main>
      {message && <p className="message" role="status">{message}<button className="link" onClick={() => setMessage('')}>OK</button></p>}
    </div>
  );
}

await startStore();
wantWallpaper();
createRoot(document.getElementById('root')!).render(<Studio />);
addEventListener('pointerup', () => void save());
addEventListener('pagehide', () => void save());
