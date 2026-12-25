'use client';

import { useEffect, type ReactNode } from 'react';
import { ToastProvider } from '../ui/Toast';

function useServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    const onLoad = () => { navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {}); };
    if (document.readyState === 'complete') onLoad();
    else window.addEventListener('load', onLoad, { once: true });
  }, []);
}

export function Providers({ children }: { children: ReactNode }) {
  useServiceWorker();
  return <ToastProvider>{children}</ToastProvider>;
}
