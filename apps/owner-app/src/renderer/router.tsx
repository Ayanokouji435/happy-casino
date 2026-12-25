/// <reference types="vite/client" />
import { Games } from './pages/Games';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { MonitorPlay } from 'lucide-react';
import type { UserRole } from '@happy-casino/shared';
import { useAuthStore } from './store/auth.store';
import { AppLayout } from './components/layout/AppLayout';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Machines } from './pages/Machines';
import { AuditLog } from './pages/audit/AuditLog';
import { UserList } from './pages/users/UserList';
import { OrdersView } from './pages/orders/OrdersView';
import { Revenue } from './pages/reports/Revenue';

const reportingRoles: UserRole[] = ['ADMIN', 'MANAGER', 'ACCOUNTANT'];
const orderRoles: UserRole[] = ['ADMIN', 'MANAGER', 'BARTENDER', 'WAITER'];
const terminalRoles: UserRole[] = ['PIT_BOSS', 'DEALER'];

function homeForRole(role: UserRole): string {
  if (reportingRoles.includes(role)) return '/dashboard';
  if (orderRoles.includes(role)) return '/orders';
  if (terminalRoles.includes(role)) return '/terminal';
  return '/login';
}

function Protected({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((state) => state.user);
  if (!user || user.role === 'CLIENT') return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RoleRoute({ roles, children }: { roles: UserRole[]; children: React.ReactNode }) {
  const role = useAuthStore((state) => state.user?.role);
  if (!role) return <Navigate to="/login" replace />;
  if (!roles.includes(role)) return <Navigate to={homeForRole(role)} replace />;
  return <>{children}</>;
}

function HomeRoute() {
  const role = useAuthStore((state) => state.user?.role);
  return <Navigate to={role ? homeForRole(role) : '/login'} replace />;
}

function TerminalGuidance() {
  return (
    <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-center py-8">
      <div className="mb-6 flex size-14 items-center justify-center rounded-2xl border border-casino-gold/30 bg-casino-gold/10 text-casino-gold">
        <MonitorPlay size={27} strokeWidth={1.8} aria-hidden="true" />
      </div>
      <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-casino-gold">Operación de sala</p>
      <h1 className="font-display text-3xl font-bold leading-tight text-white sm:text-4xl">Accede al Cliente web</h1>
      <p className="mt-4 max-w-2xl text-base leading-relaxed text-gray-300">Abre la dirección del servidor en el navegador e inicia sesión con tu cuenta de personal para supervisar u operar las mesas. Este panel muestra las herramientas administrativas disponibles para otros perfiles.</p>
      <div className="mt-8 rounded-2xl border border-white/10 bg-white/5 p-5 text-sm leading-relaxed text-gray-300">
        Si no conoces la dirección del servidor, solicita ayuda a un administrador o gerente.
      </div>
    </div>
  );
}

export const router = createBrowserRouter([
  { path: '/login', element: <Login /> },
  {
    path: '/',
    element: <Protected><AppLayout /></Protected>,
    children: [
      { index: true, element: <HomeRoute /> },
      { path: 'dashboard', element: <RoleRoute roles={reportingRoles}><Dashboard /></RoleRoute> },
      { path: 'games', element: <RoleRoute roles={['ADMIN', 'MANAGER']}><Games /></RoleRoute> },
      { path: 'machines', element: <RoleRoute roles={['ADMIN', 'MANAGER']}><Machines /></RoleRoute> },
      { path: 'audit', element: <RoleRoute roles={['ADMIN', 'MANAGER']}><AuditLog /></RoleRoute> },
      { path: 'users', element: <RoleRoute roles={['ADMIN', 'MANAGER']}><UserList /></RoleRoute> },
      { path: 'orders', element: <RoleRoute roles={orderRoles}><OrdersView /></RoleRoute> },
      { path: 'reports', element: <RoleRoute roles={reportingRoles}><Revenue /></RoleRoute> },
      { path: 'terminal', element: <RoleRoute roles={terminalRoles}><TerminalGuidance /></RoleRoute> },
      { path: '*', element: <HomeRoute /> },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
], { basename: import.meta.env.BASE_URL });
