import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/lib/i18n';
import '@/index.css';
import { App } from '@/app/App';
import { startEngine } from '@/mock/engine/syncSimulator';
import { LIVE } from '@/data/live/config';
import { startLive } from '@/data/live/liveRepo';

startEngine();
if (LIVE) startLive();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
