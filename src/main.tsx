import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AccessGate } from './auth/AccessGate';
import { App } from './ui/App';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { StoreProvider, initRuntime } from './ui/store';
import './assets/fonts/fonts.css';
import './styles.css';

const root = createRoot(document.getElementById('root')!);
initRuntime().then(() => root.render(
  <StrictMode>
    <AccessGate>
      <StoreProvider>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </StoreProvider>
    </AccessGate>
  </StrictMode>,
)).catch((e: Error) => root.render(
  <main className="gate"><div className="gate-card" role="alert"><h1>אי אפשר להתחבר</h1><p>{e.message}</p></div></main>,
));
