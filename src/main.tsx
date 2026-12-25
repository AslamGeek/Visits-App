import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Clean up any previously registered PWA service worker and Workbox caches
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    for (const registration of registrations) {
      void registration.unregister();
    }
  }).catch(() => {});
}
if ('caches' in window) {
  caches.keys().then((keys) => {
    for (const key of keys) {
      if (key.includes('workbox') || key.includes('google-fonts-cache') || key.includes('gstatic-fonts-cache')) {
        void caches.delete(key);
      }
    }
  }).catch(() => {});
}

createRoot(document.getElementById('root')!).render(<App />);
