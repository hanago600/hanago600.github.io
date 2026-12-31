import React from 'react';
import { createRoot } from 'react-dom/client';
import '@/styles/globals.css';
import { AppProviders } from '@/components/layout/AppProviders';

export function mountPage(Component: React.ComponentType) {
  const container = document.getElementById('root');
  if (!container) return;
  const root = createRoot(container);
  root.render(
    <React.StrictMode>
      <AppProviders>
        <Component />
      </AppProviders>
    </React.StrictMode>
  );
}
