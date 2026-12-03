import type { UserRole } from '@happy-casino/shared';

const roleLabels: Record<UserRole, string> = {
  ADMIN: 'Administrador',
  MANAGER: 'Gerente',
  ACCOUNTANT: 'Contabilidad',
  PIT_BOSS: 'Supervisor de piso',
  BARTENDER: 'Cantinero',
  WAITER: 'Mesero',
  DEALER: 'Crupier',
  CLIENT: 'Jugador',
};

export function roleLabel(role: UserRole, userId?: string): string {
  if (role === 'ADMIN' && userId === '00000000-0000-4000-8000-000000000001') return 'Cuenta maestra';
  return roleLabels[role];
}
