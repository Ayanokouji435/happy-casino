import { createBrowserRouter, createHashRouter, Navigate } from 'react-router-dom';
import { useAuthStore } from './store/auth.store';
import { AppLayout } from './components/layout/AppLayout';
import { Login } from './pages/Login';
import { Register } from './pages/Register';
import { Lobby } from './pages/Lobby';
import { Wallet } from './pages/Wallet';
import { History } from './pages/History';
import { Bar } from './pages/Bar';
import { Slots } from './pages/games/Slots';
import { Roulette } from './pages/games/Roulette';
import { Blackjack } from './pages/games/Blackjack';
import { DemoGame } from './pages/games/DemoGame';
import { VideoPoker } from './pages/games/VideoPoker';

import { Dashboard } from './pages/admin/Dashboard';
import { UserList } from './pages/admin/users/UserList';
import { OrdersView } from './pages/admin/orders/OrdersView';
import { Revenue } from './pages/admin/reports/Revenue';
import { PitBossView } from './pages/admin/PitBossView';
import { DealerView } from './pages/admin/DealerView';

function roleHome(role?: string): string {
  switch (role) {
    case 'CLIENT': return '/lobby';
    case 'DEALER': return '/admin/dealer';
    case 'PIT_BOSS': return '/admin/pit-boss';
    case 'BARTENDER':
    case 'WAITER': return '/admin/orders';
    case 'ADMIN':
    case 'MANAGER':
    case 'ACCOUNTANT': return '/admin/dashboard';
    default: return '/login';
  }
}
function HomeRedirect() {
  const user = useAuthStore((s) => s.user);
  return <Navigate to={roleHome(user?.role)} replace />;
}
function Protected({ children, allowedRoles }: { children: React.ReactNode, allowedRoles?: string[] }) {
  const user = useAuthStore((s) => s.user);
  
  if (!user) return <Navigate to="/login" replace />;
  
  // Si se especifican roles y el usuario no tiene permiso, lo mandamos a su inicio correspondiente
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={roleHome(user.role)} replace />;
  }
  
  return <>{children}</>;
}

// file:// reload must always reopen the real index.html, not a synthetic disk path.
// Keep the existing clean-path router for the HTTP(S) development entry point.
const createRouter = globalThis.location?.protocol === 'file:' ? createHashRouter : createBrowserRouter;
export const router = createRouter([
  { path: '/login', element: <Login /> },
  { path: '/register', element: <Register /> },
  {
    path: '/',
    element: <Protected><AppLayout /></Protected>,
    children: [
      // --- RUTAS DE CLIENTE ---
      { index: true, element: <HomeRedirect /> },
      { path: 'lobby', element: <Protected allowedRoles={['CLIENT']}><Lobby /></Protected> },
      { path: 'bar', element: <Protected allowedRoles={['CLIENT']}><Bar /></Protected> },
      { path: 'wallet', element: <Protected allowedRoles={['CLIENT']}><Wallet /></Protected> },
      { path: 'history', element: <Protected allowedRoles={['CLIENT']}><History /></Protected> },
      { path: 'game/slots', element: <Protected allowedRoles={['CLIENT']}><Slots /></Protected> },
      { path: 'game/roulette', element: <Protected allowedRoles={['CLIENT']}><Roulette /></Protected> },
      { path: 'game/blackjack', element: <Protected allowedRoles={['CLIENT']}><Blackjack /></Protected> },
      { path: 'game/dice', element: <Protected allowedRoles={['CLIENT']}><DemoGame gameId="dice" /></Protected> },
      { path: 'game/keno', element: <Protected allowedRoles={['CLIENT']}><DemoGame gameId="keno" /></Protected> },
      { path: 'game/videopoker', element: <Protected allowedRoles={['CLIENT']}><VideoPoker /></Protected> },

      // --- RUTAS DE STAFF / ADMIN ---
      { path: 'admin/dashboard', element: <Protected allowedRoles={['ADMIN', 'MANAGER', 'ACCOUNTANT']}><Dashboard /></Protected> },
      { path: 'admin/users', element: <Protected allowedRoles={['ADMIN', 'MANAGER']}><UserList /></Protected> },
      { path: 'admin/orders', element: <Protected allowedRoles={['ADMIN', 'MANAGER', 'BARTENDER', 'WAITER']}><OrdersView /></Protected> },
      { path: 'admin/reports', element: <Protected allowedRoles={['ADMIN', 'MANAGER', 'ACCOUNTANT']}><Revenue /></Protected> },
      { path: 'admin/pit-boss', element: <Protected allowedRoles={['ADMIN', 'MANAGER', 'PIT_BOSS']}><PitBossView /></Protected> },
      { path: 'admin/dealer', element: <Protected allowedRoles={['DEALER']}><DealerView /></Protected> },
    ],
  },
  { path: '*', element: <HomeRedirect /> },
]);
