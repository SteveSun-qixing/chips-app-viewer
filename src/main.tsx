import { createRoot } from 'react-dom/client';

import { App } from '@/App';
import { ensurePluginInitListener } from '@/utils/plugin-init';
import '@/styles/index.css';

ensurePluginInitListener();

const rootElement = document.querySelector('#app');

if (rootElement) {
  createRoot(rootElement).render(<App />);
}
