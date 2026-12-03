import { useEffect, useState } from 'react';
import { Card, Button, Input, roleLabel } from '@happy-casino/ui';
import { adminApi, type AdminUser } from '../../../api/admin.api';
import { useAuthStore } from '../../../store/auth.store';
import { CheckCircle, ShieldAlert, Plus, X } from 'lucide-react';

export function UserList() {
  const actor = useAuthStore(state => state.user);
  const canCreateUser = actor?.role === 'ADMIN';
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState({ email: '', username: '', password: '', role: 'WAITER' });
  const [error, setError] = useState('');

  const load = async () => {
    try {
      const data = await adminApi.getUsers();
      setUsers(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const toggle = async (id: string, current: boolean) => {
    await adminApi.toggleUserStatus(id, !current);
    load();
  };

  const handleCreate = async () => {
    if (useAuthStore.getState().user?.role !== 'ADMIN') return;
    setError('');
    try {
      await adminApi.createUser(formData);
      setShowModal(false);
      setFormData({ email: '', username: '', password: '', role: 'WAITER' });
      load();
    } catch (e: any) {
      setError(e.message || 'Error al crear usuario');
    }
  };

  if (loading) return <div className="p-8 text-gray-400">Cargando usuarios...</div>;

  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold tracking-tight text-white">Gestión de usuarios y roles</h1>
        {canCreateUser && (
          <Button onClick={() => setShowModal(true)} className="flex items-center gap-2">
            <Plus size={18} /> Crear Nuevo Usuario
          </Button>
        )}
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-white/10 bg-white/5 text-sm text-gray-400">
                <th className="p-4 font-medium">Usuario</th>
                <th className="p-4 font-medium">Correo</th>
                <th className="p-4 font-medium">Rol</th>
                <th className="p-4 font-medium">Saldo</th>
                <th className="p-4 font-medium">Estado</th>
                <th className="p-4 font-medium text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {users.map(u => (
                <tr key={u.id} className="border-b border-white/5 hover:bg-white/5 transition-colors">
                  <td className="p-4 flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center">
                      <span className="text-xs font-bold text-white">{u.username.charAt(0).toUpperCase()}</span>
                    </div>
                    <span className="font-medium text-white">{u.username}</span>
                  </td>
                  <td className="p-4 text-gray-400">{u.email}</td>
                  <td className="p-4">
                    <span className="text-sm font-medium text-gray-200">{roleLabel(u.role, u.id)}</span>
                  </td>
                  <td className="p-4 text-sm tabular-nums text-gray-300">{u.wallet ? `${u.wallet.balance.toFixed(2)} créditos demo` : 'Sin billetera'}</td>
                  <td className="p-4">
                    {u.isActive ? (
                      <span className="flex items-center gap-1 text-sm text-casino-green"><CheckCircle size={14}/> Activo</span>
                    ) : (
                      <span className="flex items-center gap-1 text-sm text-gray-400"><ShieldAlert size={14}/> Desactivado</span>
                    )}
                  </td>
                  <td className="p-4 text-right">
                    {u.id !== '00000000-0000-4000-8000-000000000001' && u.id !== actor?.id &&
                      !(actor?.role === 'MANAGER' && ['ADMIN', 'MANAGER'].includes(u.role)) && (
                      <Button size="sm" variant="secondary" onClick={() => toggle(u.id, u.isActive)}>
                        {u.isActive ? 'Desactivar' : 'Activar'}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Modal para Crear Usuario */}
      {canCreateUser && showModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50">
          <Card role="dialog" aria-modal="true" aria-labelledby="staff-create-heading" className="relative mx-4 max-h-[90dvh] w-full max-w-md overflow-y-auto overscroll-contain p-6" glow="gold">
            <button type="button" aria-label="Cerrar formulario" onClick={() => setShowModal(false)} className="absolute top-4 right-4 grid size-11 place-items-center text-gray-400 hover:text-white">
              <X size={20} aria-hidden="true" />
            </button>
            <h2 id="staff-create-heading" className="mb-6 pr-10 text-xl font-semibold text-white">Crear usuario</h2>
            
            <div className="space-y-4">
              <Input 
                label="Correo electrónico"
                type="email" 
                value={formData.email} 
                onChange={e => setFormData({...formData, email: e.target.value})} 
              />
              <Input 
                label="Apodo"
                value={formData.username} 
                onChange={e => setFormData({...formData, username: e.target.value})} 
              />
              <Input 
                label="Contraseña" 
                type="password" 
                value={formData.password} 
                onChange={e => setFormData({...formData, password: e.target.value})} 
              />
              
              <div>
                <label htmlFor="client-new-user-role" className="mb-2 ml-1 block text-sm font-medium text-gray-400">Rol</label>
                <select 
                  id="client-new-user-role"
                  className="w-full bg-black/40 border border-casino-border rounded-lg p-3 text-white outline-none focus:border-casino-gold"
                  value={formData.role}
                  onChange={e => setFormData({...formData, role: e.target.value})}
                >
                  {(['MANAGER', 'ACCOUNTANT', 'PIT_BOSS', 'BARTENDER', 'WAITER', 'DEALER', 'ADMIN'] as const).map(role => <option key={role} value={role}>{roleLabel(role)}</option>)}
                </select>
              </div>

              {error && <p className="text-sm text-casino-red bg-casino-red/10 p-2 rounded">{error}</p>}

              <div className="flex gap-3 mt-6">
                <Button onClick={handleCreate} fullWidth>Guardar y Crear</Button>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
