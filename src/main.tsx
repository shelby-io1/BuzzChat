import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

try {
  const savedFontSize = localStorage.getItem('buzzchat_msg_font_size');
  const map: Record<string, string> = {
    small: '13px',
    default: '14.5px',
    large: '16.5px',
  };
  if (savedFontSize && map[savedFontSize]) {
    document.documentElement.style.setProperty('--cf-msg-font-size', map[savedFontSize]);
  }
} catch {
  // Ignore storage restrictions
}

createRoot(document.getElementById('root')!).render(<App />);
