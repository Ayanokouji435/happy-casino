import { Outlet } from 'react-router-dom';
import { roleLabel } from '@happy-casino/ui';
import { useAuthStore } from '../../store/auth.store';
import { Sidebar } from './Sidebar';

export function AppLayout() {
  const user = useAuthStore(state => state.user);
  return (
    <div className="flex h-dvh min-h-0 w-full overflow-hidden bg-[#11131b] text-white">
      <Sidebar />
      <main id="main-content" className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {user && (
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
