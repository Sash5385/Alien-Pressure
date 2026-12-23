import './pwa';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { TouchTips } from './TouchTips';

createRoot(document.getElementById('root')!).render(<><App /><TouchTips /></>);
