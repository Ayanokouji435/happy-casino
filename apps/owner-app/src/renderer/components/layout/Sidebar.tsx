import { NavLink, useNavigate } from 'react-router-dom';
import { roleLabel } from '@happy-casino/ui';
import type { UserRole } from '@happy-casino/shared';
import { Gamepad2, History, BarChart3, ClipboardList, LayoutDashboard, LogOut, MonitorPlay, Users } from 'lucide-react';
import clsx from 'clsx';
import { useAuthStore } from '../../store/auth.store';

const links: { to: string; label: string; icon: typeof LayoutDashboard; roles: UserRole[] }[] = [
  { to: '/dashboard', label: 'Inicio', icon: LayoutDashboard, roles: ['ADMIN', 'MANAGER', 'ACCOUNTANT'] },
  { to: '/users', label: 'Usuarios', icon: Users, roles: ['ADMIN', 'MANAGER'] },
  { to: '/games', label: 'Juegos', icon: Gamepad2, roles: ['ADMIN', 'MANAGER'] },
  { to: '/machines', label: 'Máquinas', icon: MonitorPlay, roles: ['ADMIN', 'MANAGER'] },
  { to: '/audit', label: 'Auditoría', icon: History, roles: ['ADMIN', 'MANAGER'] },
  { to: '/orders', label: 'Cola de pedidos', icon: ClipboardList, roles: ['ADMIN', 'MANAGER', 'BARTENDER', 'WAITER'] },
  { to: '/reports', label: 'Reportes', icon: BarChart3, roles: ['ADMIN', 'MANAGER', 'ACCOUNTANT'] },
  { to: '/terminal', label: 'Operación de sala', icon: MonitorPlay, roles: ['PIT_BOSS', 'DEALER'] },
];

export function Sidebar() {
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const navigate = useNavigate();

  return (
    <aside className="z-10 flex h-full w-[72px] shrink-0 flex-col border-r border-white/10 bg-[#0a0a0f]/90 backdrop-blur-xl lg:w-[260px]" aria-label="Panel de personal">
      <div className="flex min-h-24 items-center justify-center border-b border-white/5 px-3 lg:justify-start lg:gap-3 lg:px-5">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-casino-gold/25 bg-casino-gold/10 font-display text-base font-bold text-casino-gold" aria-hidden="true">HC</div>
        <div className="hidden min-w-0 lg:block">
          <p className="truncate font-display text-lg font-bold text-white">Happy Casino</p>
          <p className="truncate text-xs font-medium text-casino-gold">Panel de personal</p>
        </div>
      </div>

      <nav aria-label="Navegación principal" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overscroll-contain px-2 py-5 lg:px-3">
        {links.filter((link) => user && link.roles.includes(user.role)).map((link) => {
          const Icon = link.icon;
          return (
            <NavLink key={link.to} to={link.to} title={link.label} aria-label={link.label} className={({ isActive }) => clsx(
              'flex min-h-11 items-center justify-center gap-3 rounded-xl border px-2 py-2.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-casino-gold lg:justify-start lg:px-3',
              isActive ? 'border-casino-gold/25 bg-casino-gold/10 text-casino-gold' : 'border-transparent text-gray-400 hover:bg-white/5 hover:text-white'
            )}>
              <Icon size={20} strokeWidth={1.9} className="shrink-0" aria-hidden="true" />
              <span className="hidden truncate lg:inline">{link.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-2 lg:p-3">
        <div className="hidden min-w-0 px-3 py-3 lg:block">
          <p className="truncate text-sm font-semibold text-white" title={user?.username}>{user?.username}</p>
          <p className="truncate text-xs text-gray-400">{user ? roleLabel(user.role, user.id) : ''}</p>
        </div>
        <button type="button" onClick={() => { logout(); navigate('/login', { replace: true }); }} title="Cerrar sesión" aria-label="Cerrar sesión" className="flex min-h-11 w-full items-center justify-center gap-3 rounded-xl border border-red-400/15 bg-red-400/5 px-2 py-2.5 text-sm font-medium text-red-300 hover:bg-red-400/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-300 lg:justify-start lg:px-3">
          <LogOut size={19} strokeWidth={1.9} className="shrink-0" aria-hidden="true" />
          <span className="hidden lg:inline">Cerrar sesión</span>
        </button>
      </div>
    </aside>
  );
}
