import './pwa';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyTheme, loadTheme } from './ui';
import { TouchTips } from './TouchTips';

applyTheme(loadTheme()); // тема інтерфейсу до першого кадру
createRoot(document.getElementById('root')!).render(<><App /><TouchTips /></>);
