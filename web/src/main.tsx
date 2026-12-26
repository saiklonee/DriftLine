import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { CrashScreen } from './components/CrashScreen';
import './index.css';
import { queryClient } from './lib/queries';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <CrashScreen>
          <App />
        </CrashScreen>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
