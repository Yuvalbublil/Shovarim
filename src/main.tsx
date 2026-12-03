import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App.tsx';
import { ToastProvider } from './components/toast.tsx';
import { I18nProvider } from './i18n/index.tsx';
import { persistOptions, queryClient } from './queryClient.ts';
import './index.css';

registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      <I18nProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </I18nProvider>
    </PersistQueryClientProvider>
  </StrictMode>,
);
