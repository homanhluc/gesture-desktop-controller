import { createRoot } from 'react-dom/client';
import '@fontsource/alegreya-sans/400.css';
import '@fontsource/alegreya-sans/700.css';
import '@fontsource/alegreya-sans/800.css';
import './tokens.css';
import './ui.css';
import { App } from './App';
import { StoreProvider } from './store';

createRoot(document.getElementById('root')!).render(<StoreProvider><App /></StoreProvider>);
