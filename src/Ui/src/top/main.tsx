import { createRoot } from 'react-dom/client';
import { startStore } from '../model/store';
import { Top } from './Top';

await startStore();
createRoot(document.getElementById('root')!).render(<Top />);
