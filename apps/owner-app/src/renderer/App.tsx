import { SessionMonitor } from '@happy-casino/ui';
import { useAuthStore } from './store/auth.store';
import { RouterProvider } from 'react-router-dom';
import { router } from './router';

export function App() {
  const user = useAuthStore(state => state.user);
  const logout = useAuthStore(state => state.logout);
  return <>
    {user && <SessionMonitor logout={logout} timeoutMinutes={15} />}
    <RouterProvider router={router} />
  </>;
}