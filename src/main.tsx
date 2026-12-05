import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import {
  ErrorBoundary,
  isChunkLoadError,
  triggerGuardedAutoReload,
} from './components/ErrorBoundary.tsx';
import './index.css';

// Register service worker in production only (without forcing disruptive mid-session reloads)
try {
  if (import.meta.env.PROD) {
    registerSW({
      immediate: true,
      onRegisterError(err) {
        console.warn('Service worker registration skipped:', err);
      },
    });
  } else if ('serviceWorker' in navigator) {
    void navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((reg) => {
        void reg.unregister();
      });
    });
  }
} catch {
  // Ignore in restricted browsing contexts (e.g. private iframes)
}

// Automatically recover once if a stale bundle chunk fails to load after an app update
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  triggerGuardedAutoReload();
});

window.addEventListener('error', (event) => {
  if (isChunkLoadError(event.error || event.message)) {
    triggerGuardedAutoReload();
  }
});

window.addEventListener('unhandledrejection', (event) => {
  if (isChunkLoadError(event.reason)) {
    event.preventDefault();
    triggerGuardedAutoReload();
  }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
