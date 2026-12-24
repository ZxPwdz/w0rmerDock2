import { createRoot } from 'react-dom/client';
import { getState, startStore } from '../model/store';
import { Dock } from './Dock';
import { showToast } from './ui';

await startStore();
createRoot(document.getElementById('root')!).render(<Dock />);

const { notice } = getState();
if (notice) showToast(notice, { seconds: 30, raise: true });
