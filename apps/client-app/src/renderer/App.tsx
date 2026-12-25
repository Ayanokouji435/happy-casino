import { SessionMonitor } from '@happy-casino/ui';
import { useAuthStore } from './store/auth.store';
import { Kiosk } from './Kiosk';
import { kioskMode } from './kioskMode';
import { RouterProvider } from 'react-router-dom';
import { router } from './router';

export function App() {
  const user = useAuthStore(state => state.user);
  const logout = useAuthStore(state => state.logout);
  const app = <>
    {user && <SessionMonitor logout={logout} timeoutMinutes={kioskMode ? 0 : 15} />}
    <RouterProvider router={router} />
  </>;
  return kioskMode ? <Kiosk>{app}</Kiosk> : app;
}