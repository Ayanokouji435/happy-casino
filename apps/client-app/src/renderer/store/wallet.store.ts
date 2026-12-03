import { create } from 'zustand';
import { walletApi, type Transaction } from '@happy-casino/shared';
import { useAuthStore, captureSession, isCurrentSession, invalidateBalance, refreshBalance, type SessionSnapshot } from './auth.store';
import { readPending, reservePending, clearPending } from './pending-command';

export type Movement = { action: 'deposit' | 'withdraw'; amount: number; requestId: string };
interface WalletState {
  transactions: Transaction[]; isLoading: boolean; error: string | null;
  pending: Movement | null; pendingReady: boolean;
  loadPending: () => Promise<void>; loadTransactions: () => Promise<void>;
  deposit: (amount: number) => Promise<void>; withdraw: (amount: number) => Promise<void>;
  recover: (shown: Movement) => Promise<void>; resolve: (shown: Movement) => Promise<void>;
}
let historyRead = 0, movement = 0, pendingRead = 0;
const storageKey = (user: string) => `casino:${user}:wallet:pending`;
export const useWalletStore = create<WalletState>((set, get) => {
  const pendingFor = async (session: SessionSnapshot) => {
    const sequence = ++pendingRead;
    const pending = await readPending<Movement>(storageKey(session.userId));
    if (isCurrentSession(session) && sequence === pendingRead) set({ pending, pendingReady: true });
    return pending;
  };
  const loadPending = async () => {
    const session = captureSession(); if (!session) return;
    try { await pendingFor(session); } catch (error: any) { if (isCurrentSession(session)) set({ error: error.message, pendingReady: false }); }
  };
  const load = async (session: SessionSnapshot | null, reconcile = true) => {
    if (!isCurrentSession(session)) return;
    const sequence = ++historyRead;
    set({ isLoading: true, error: null });
    try {
      const [list] = await Promise.all([walletApi.getTransactions(), reconcile ? refreshBalance(session) : Promise.resolve(null)]);
      if (isCurrentSession(session) && sequence === historyRead) set({ transactions: Array.isArray(list) ? list : [] });
    } catch (error: any) { if (isCurrentSession(session) && sequence === historyRead) set({ error: error.message || 'No se pudo actualizar la billetera' }); }
    finally { if (isCurrentSession(session) && sequence === historyRead) set({ isLoading: false }); }
  };
  const move = async (action: Movement['action'], amount: number, resolution = false, shown = get().pending) => {
    const session = captureSession(); if (!session) throw new Error('Inicia sesión');
    if (get().isLoading) throw new Error('Operación en curso');
    const sequence = ++movement;
    set({ isLoading: true, error: null });
    try {
      const old = await pendingFor(session); if (!isCurrentSession(session)) return;
      if (old && (!shown || old.requestId !== shown.requestId || old.action !== action || old.amount !== amount)) throw new Error('Otra ventana cambió el pendiente: revisa y confirma los parámetros ahora mostrados');
      if (resolution && !shown) return;
      const candidate = shown ?? { action, amount, requestId: crypto.randomUUID() };
      const pending = await reservePending(storageKey(session.userId), candidate, resolution);
      if (!isCurrentSession(session)) return;
      pendingRead++; set({ pending, pendingReady: true });
      if (pending.requestId !== candidate.requestId) throw new Error('Otra ventana reservó un movimiento: revisa y recupera los parámetros mostrados');
      invalidateBalance(session);
      if (resolution) {
        const settled = await walletApi.resolveCommand(pending.requestId);
        if (!isCurrentSession(session)) return;
        if (!['completed','cancelled'].includes(settled.state)) throw new Error('Resolución no concluyente');
      } else await walletApi[pending.action](pending.amount, pending.requestId);
      if (!isCurrentSession(session)) return;
      const current = await refreshBalance(session);
      if (!isCurrentSession(session)) return;
      if (!current && useAuthStore.getState().balanceStatus !== 'current') throw new Error('Saldo actual pendiente de actualización; conserva el mismo movimiento');
      await clearPending(storageKey(session.userId), pending.requestId);
      if (!isCurrentSession(session)) return;
      await pendingFor(session);
    } catch (error: any) {
      if (!isCurrentSession(session)) return;
      // ANY failed attempt, including a later 4xx, leaves earlier attempts uncertain.
      // Only a successful original reply or atomic server resolution can release P1.
      set({ error: error.message || 'Error en la operación' }); throw error;
    } finally { if (isCurrentSession(session) && sequence === movement) set({ isLoading: false }); }
    if (isCurrentSession(session)) await load(session, false);
  };
  const recover = async (shown: Movement, resolution = false) => {
    if (shown) await move(shown.action, shown.amount, resolution, shown);
  };
  return { transactions: [], isLoading: false, error: null, pending: null, pendingReady: false, loadPending,
    loadTransactions: () => load(captureSession()), deposit: amount => move('deposit', amount), withdraw: amount => move('withdraw', amount), recover: shown => recover(shown), resolve: shown => recover(shown, true) };
});
useAuthStore.subscribe((current, previous) => {
  if (current.sessionGeneration !== previous.sessionGeneration || current.token !== previous.token || current.user?.id !== previous.user?.id) {
    historyRead++; movement++; pendingRead++;
    useWalletStore.setState({ transactions: [], isLoading: false, error: null, pending: null, pendingReady: false });
  }
});
