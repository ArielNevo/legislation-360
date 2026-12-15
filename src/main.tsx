import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AccessGate } from './auth/AccessGate';
import { App } from './ui/App';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { RUNTIME, StoreProvider, initRuntime } from './ui/store';
import { lazy, Suspense } from 'react';
import './assets/fonts/fonts.css';
import './styles.css';

// After a new release, a cached index.html may point to screen chunks that are gone. Reload once under a fresh URL
// (the same idea as the CDO portals' release check); the hash route is kept.
addEventListener('vite:preloadError', (e) => {
  const u = new URL(location.href);
  if (u.searchParams.has('rel')) return;
  e.preventDefault();
  u.searchParams.set('rel', String(Date.now()));
  location.replace(u.toString());
});

const root = createRoot(document.getElementById('root')!);
const app = (
  <StoreProvider>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StoreProvider>
);
if (RUNTIME === 'supabase') {
  // Shared pilot: Supabase sign-in (invite-only) replaces the demo access code; the runtime starts after sign-in.
  const SupabaseGate = lazy(() => import('./auth/SupabaseGate').then((m) => ({ default: m.SupabaseGate })));
  root.render(
    <StrictMode>
      <Suspense fallback={<div className="gate"><div className="gate-card" role="status"><p>טוען…</p></div></div>}>
        <SupabaseGate init={initRuntime}>{app}</SupabaseGate>
      </Suspense>
    </StrictMode>,
  );
} else {
  initRuntime().then(() => root.render(
    <StrictMode>
      <AccessGate>{app}</AccessGate>
    </StrictMode>,
  )).catch((e: Error) => root.render(
    <main className="gate"><div className="gate-card" role="alert"><h1>אי אפשר להתחבר</h1><p>{e.message}</p></div></main>,
  ));
}
