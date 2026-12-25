import { createJSONStorage } from 'zustand/middleware';
import { kioskMode } from '../kioskMode';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { RegisterInput, User, Wallet } from '@happy-casino/shared';
import { authApi, setAuthToken, walletApi } from '@happy-casino/shared';

export interface SessionSnapshot { userId: string; token: string; generation: number }
interface AuthState {
  user: User | null;
  token: string | null;
  sessionGeneration: number;
  balanceStatus: 'current' | 'stale' | 'loading' | 'error';
  isLoading: boolean;
  error: string | null;
  login: (username: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => void;
}
let balanceRead = 0;
export const useAuthStore = create<AuthState>()(
  persist((set, get) => {
    const begin = () => {
      const generation = get().sessionGeneration + 1;
      balanceRead++;
      setAuthToken(null);
      set({ user: null, token: null, sessionGeneration: generation, balanceStatus: 'stale', isLoading: true, error: null });
      return generation;
    };
    const authenticate = async (request: () => ReturnType<typeof authApi.login>) => {
      const generation = begin();
      try {
        const { accessToken, user } = await request();
        if (get().sessionGeneration !== generation) return;
        if (kioskMode && user.role !== 'CLIENT') throw new Error('Esta caja solo admite jugadores');
        setAuthToken(accessToken);
        set({ user, token: accessToken, balanceStatus: 'current', isLoading: false });
      } catch (error: any) {
        if (get().sessionGeneration !== generation) return;
        set({ error: error.message || 'Error de autenticación', isLoading: false });
        throw error;
      }
    };
    return {
      user: null, token: null, sessionGeneration: 0, balanceStatus: 'stale', isLoading: false, error: null,
      login: (username, password) => authenticate(() => authApi.login({ username, password })),
      register: input => authenticate(() => authApi.register(input)),
      logout: () => { begin(); set({ isLoading: false }); },
    };
  }, {
    name: 'happy-casino-auth',
    storage: createJSONStorage(() => sessionStorage),
    partialize: state => kioskMode ? { user: null, token: null } : ({ user: state.user, token: state.token }),
    onRehydrateStorage: () => state => {
      if (state) {
        if (kioskMode) { state.user = null; state.token = null; }
        state.sessionGeneration++;
        state.balanceStatus = 'stale';
        setAuthToken(state.token);
      }
    },
  }),
);

export function captureSession(): SessionSnapshot | null {
  const state = useAuthStore.getState();
  return state.user && state.token ? { userId: state.user.id, token: state.token, generation: state.sessionGeneration } : null;
}
export function isCurrentSession(session: SessionSnapshot | null): session is SessionSnapshot {
  const state = useAuthStore.getState();
  return !!session && state.user?.id === session.userId && state.token === session.token && state.sessionGeneration === session.generation;
}
export function invalidateBalance(session: SessionSnapshot | null) {
  if (!isCurrentSession(session)) return;
  balanceRead++;
  useAuthStore.setState({ balanceStatus: 'stale' });
}
// Mutation responses deliberately keep their original idempotent outcome/snapshot.
// Only a separately authenticated current read may update the displayed wallet.
export async function refreshBalance(session = captureSession(), validate?: (wallet: Wallet) => boolean) {
  if (!isCurrentSession(session)) return null; // Guard BEFORE apiRequest reads the global token.
  const sequence = ++balanceRead;
  useAuthStore.setState({ balanceStatus: 'loading' });
  try {
    const wallet = await walletApi.getBalance();
    if (!isCurrentSession(session) || sequence !== balanceRead) return null;
    if (validate && !validate(wallet)) throw new Error('La respuesta no confirma el saldo de esta cuenta');
    useAuthStore.setState(state => ({ user: state.user ? { ...state.user, balance: wallet.balance } : null, balanceStatus: 'current' }));
    return wallet;
  } catch (error) {
    if (!isCurrentSession(session) || sequence !== balanceRead) return null;
    useAuthStore.setState({ balanceStatus: 'error' });
    throw error;
  }
}
