import { useLayoutEffect, useRef } from 'react';
import { rememberGame } from '../../pages/Lobby';
import { Outlet, useLocation } from 'react-router-dom';
import { colors, roleLabel } from '@happy-casino/ui';
import { Sidebar } from './Sidebar';
import { useAuthStore } from '../../store/auth.store';

export function AppLayout() {
  const main = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  useLayoutEffect(() => { main.current?.scrollTo(0, 0); }, [pathname]);
  const user = useAuthStore(state => state.user);
  const isClient = user?.role === 'CLIENT';
  useLayoutEffect(() => {
    if (isClient && user && pathname.startsWith('/game/')) rememberGame(user.id, pathname.slice(6));
  }, [isClient, user?.id, pathname]);
  return (
    <div className="flex h-dvh overflow-hidden font-sans" style={{
      background: isClient ? colors.background : '#11131b',
      color: colors.text,
    }}>
      <Sidebar />
      <main ref={main} className={isClient ? 'min-w-0 flex-1 overflow-y-auto p-4 sm:p-8' : 'min-w-0 flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8'}>
        {user && !isClient && (
          <p className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-white/10 pb-3 text-sm text-gray-300 lg:hidden">
            <span className="break-all font-semibold text-white">{user.username}</span>
            <span>{roleLabel(user.role, user.id)}</span>
          </p>
        )}
        <Outlet />
      </main>
    </div>
  );
}
