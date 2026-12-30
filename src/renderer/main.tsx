import { createRoot } from 'react-dom/client';
if ((window as any).nexora?.platform === 'win32') document.documentElement.classList.add('win');
import { App } from './App';
import { Splash } from './components/Intro';
import { init } from './state';
import { startStill } from './still';
import './styles.css';
if (location.hash === '#splash') {
  document.body.classList.add('splash');
  createRoot(document.getElementById('root')!).render(<Splash />);
} else {
  startStill();
  createRoot(document.getElementById('root')!).render(<App />);
  init().catch(e => { document.getElementById('root')!.textContent = 'NEXORA không khởi động được: ' + e.message; });
}
