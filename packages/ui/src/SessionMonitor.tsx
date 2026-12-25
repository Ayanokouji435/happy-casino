import { useEffect, useState } from 'react';

export function SessionMonitor({ logout, timeoutMinutes }: {
  logout: () => void; timeoutMinutes: number;
}) {
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    let last = Date.now();
    const check = () => {
      if (timeoutMinutes && Date.now() - last >= timeoutMinutes * 60000) logout();
    };
    const activity = () => { check(); last = Date.now(); };
    const timer = window.setInterval(check, 5000);
    window.addEventListener('casino-session-expired', logout);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    document.addEventListener('pointerdown', activity, true);
    document.addEventListener('keydown', activity, true);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      window.removeEventListener('casino-session-expired', logout);
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
      document.removeEventListener('pointerdown', activity, true);
      document.removeEventListener('keydown', activity, true);
      document.removeEventListener('visibilitychange', check);
    };
  }, [logout, timeoutMinutes]);
  return offline ? <div role="alert" className="fixed inset-x-0 top-0 z-50 bg-amber-200 p-3 text-center font-semibold text-black">
    Sin conexión. Al volver, revisa las operaciones pendientes antes de repetirlas.
  </div> : null;
}
