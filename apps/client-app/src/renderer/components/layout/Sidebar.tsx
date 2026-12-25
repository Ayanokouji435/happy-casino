import { kioskMode } from '../../kioskMode';
import { useState, useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/auth.store';
import { roleLabel } from '@happy-casino/ui';
import { 
  Maximize, Minimize, Gamepad2, Wallet as WalletIcon, History, LogOut, User, GlassWater,
  LayoutDashboard, Users, ClipboardList, BarChart3, Shield, LayoutGrid, Diamond
} from 'lucide-react';
import clsx from 'clsx';

function FullscreenButton() {
  const [full, setFull] = useState(!!document.fullscreenElement);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const changed = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, []);
  const Icon = full ? Minimize : Maximize;
  if ((kioskMode && full) || !document.fullscreenEnabled) return null;
  return <button type="button" aria-pressed={full} title="Pantalla completa"
    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl text-sm text-gray-300 hover:bg-white/5"
    onClick={async () => {
      try {
        setFailed(false);
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch { setFailed(true); }
    }}>
    <Icon size={18} aria-hidden="true"/>
    <span className="max-md:sr-only">{failed ? 'Pantalla completa bloqueada' : full ? 'Salir de pantalla completa' : 'Pantalla completa'}</span>
  </button>;
}

export function Sidebar() {
  const user = useAuthStore((s) => s.user);
  const balanceStatus = useAuthStore((s) => s.balanceStatus);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();

  if (!user) return null;

  const links = [
    // Cliente
    { to: '/lobby', label: 'Lobby', icon: Gamepad2, roles: ['CLIENT'] },
    { to: '/bar', label: 'Bar y bebidas', icon: GlassWater, roles: ['CLIENT'] },
    { to: '/wallet', label: 'Billetera', icon: WalletIcon, roles: ['CLIENT'] },
    { to: '/history', label: 'Historial', icon: History, roles: ['CLIENT'] },
    // Admin / Staff
    { to: '/admin/dashboard', label: 'Contabilidad', icon: LayoutDashboard, roles: ['ADMIN', 'MANAGER', 'ACCOUNTANT'] },
    { to: '/admin/users', label: 'Usuarios', icon: Users, roles: ['ADMIN', 'MANAGER'] },
    { to: '/admin/orders', label: 'Pedidos', icon: ClipboardList, roles: ['ADMIN', 'MANAGER', 'BARTENDER', 'WAITER'] },
    { to: '/admin/reports', label: 'Reportes', icon: BarChart3, roles: ['ADMIN', 'MANAGER', 'ACCOUNTANT'] },
    // Nuevos Roles
    { to: '/admin/pit-boss', label: 'Supervisión de piso', icon: Shield, roles: ['ADMIN', 'MANAGER', 'PIT_BOSS'] },
    { to: '/admin/dealer', label: 'Mi mesa', icon: LayoutGrid, roles: ['DEALER'] },
  ];

  const allowedLinks = links.filter(l => l.roles.includes(user.role));
  const isClient = user.role === 'CLIENT';
  const compact = isClient ? 'max-md' : 'max-lg';

  return (
    <aside className={clsx('flex h-full w-60 shrink-0 flex-col overflow-y-auto border-r border-white/10 bg-[#0c0e15]',
      compact === 'max-md' ? 'max-md:w-16' : 'max-lg:w-[4.5rem]')}>
      <div className={clsx('flex items-center gap-3 p-5', isClient ? 'max-md:justify-center max-md:px-0' : 'max-lg:justify-center max-lg:px-0')}>
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-gold-gradient text-[#171109]">
          <Diamond size={21} aria-hidden="true" />
        </div>
        <p className={clsx('whitespace-nowrap font-display text-xl font-bold text-white', isClient ? 'max-md:sr-only' : 'max-lg:sr-only')}>Happy Casino</p>
      </div>

      <div className={clsx('mx-3 mb-5 rounded-xl border border-white/10 bg-white/5 p-3',
        isClient ? 'max-md:hidden' : 'max-lg:hidden')}>
        <div className="flex items-center gap-3">
          <div className="grid size-8 shrink-0 place-items-center rounded-full bg-white/10">
            <User size={16} className="text-gray-300" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white break-all">{user.username}</p>
            <p className="text-xs text-gray-400">{roleLabel(user.role, user.id)}</p>
          </div>
        </div>
        {isClient && (
          <div className="mt-3 border-t border-white/10 pt-3 text-sm font-semibold text-casino-gold tabular-nums">
            {balanceStatus === 'current' ? `${(user.balance ?? 0).toFixed(2)} créditos` : 'Saldo sin actualizar'}
          </div>
        )}
      </div>

      <nav aria-label="Navegación principal" className="flex flex-1 flex-col gap-1.5 px-2.5">
        {allowedLinks.map((l) => {
          const Icon = l.icon;
          return (
            <NavLink key={l.to} to={l.to} title={l.label} className={({ isActive }) => clsx(
              'flex min-h-11 items-center gap-3 rounded-xl border px-3 py-2 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-casino-gold',
              isClient ? 'max-md:justify-center max-md:px-0' : 'max-lg:justify-center max-lg:px-0',
              isActive 
                ? 'border-casino-gold/30 bg-casino-gold/12 text-[#f0d78a]'
                : 'border-transparent text-gray-300 hover:bg-white/5 hover:text-white'
            )}>
              <Icon size={19} className="shrink-0" aria-hidden="true" />
              <span className={isClient ? 'max-md:sr-only' : 'max-lg:sr-only'}>{l.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="mt-4 border-t border-white/10 px-2.5 py-3">
        {isClient && <FullscreenButton />}
        <button 
          type="button" onClick={() => { logout(); navigate('/login'); }} title="Cerrar sesión"
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-2 text-sm font-medium text-gray-300 transition-colors duration-150 hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-casino-gold"
        >
          <LogOut size={18} aria-hidden="true" />
          <span className={isClient ? 'max-md:sr-only' : 'max-lg:sr-only'}>Cerrar sesión</span>
        </button>
      </div>
    </aside>
  );
}
