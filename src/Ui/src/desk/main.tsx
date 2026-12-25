import { createRoot } from 'react-dom/client';
import { startStore } from '../model/store';
import { Desk } from './Desk';

await startStore();
createRoot(document.getElementById('root')!).render(<Desk />);
