import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './index.css';

// When a new PWA Service Worker takes control, reload once so updates appear immediately
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
