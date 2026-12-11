import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AccessGate } from './auth/AccessGate';
import { App } from './ui/App';
import { StoreProvider } from './ui/store';
import './assets/fonts/fonts.css';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AccessGate>
      <StoreProvider>
        <App />
      </StoreProvider>
    </AccessGate>
  </StrictMode>,
);
