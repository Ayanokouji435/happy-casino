import { useEffect, useRef, useState } from 'react';
import { ordersApi, walletApi, type Product, type Table, type Order, type OrderCommand } from '@happy-casino/shared';
import { useGameSession } from '../pages/games/use-game-session';
import { usePendingCommand } from './use-pending-command';
import { isQuarantined, pendingId } from './pending-command';
import { invalidateBalance, refreshBalance } from './auth.store';
import { validOrder, validProduct, validTable, acknowledgesOrder, followsOrder } from './order-validation';

// This hook lives in a component keyed by session generation; no global order cache.
export function useOrdersStore() {
  const { session, current } = useGameSession();
  const pending = usePendingCommand<OrderCommand>(`casino:${session?.userId}:bar:pending`, current);
  const [menu, setMenu] = useState<Product[]>([]), [tables, setTables] = useState<Table[]>([]), [myOrders, setMyOrders] = useState<Order[]>([]);
  const [isLoading, setLoading] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [lastOrder, setLastOrder] = useState<Order | null>(null), [fresh, setFresh] = useState(false);
  const locked = useRef(false), reading = useRef(false);
  const reload = async (force = false) => {
    if (!current() || reading.current || (locked.current && !force)) return false;
    reading.current = true;
    setLoading(true);
    try {
      const nextMenu = await ordersApi.getMenu();
      if (!current()) return false;
      const nextTables = await ordersApi.getTables();
      if (!current()) return false;
      const nextOrders = await ordersApi.getMyOrders();
      if (!current()) return false;
      if (!Array.isArray(nextMenu) || !nextMenu.every(validProduct) || !Array.isArray(nextTables) || !nextTables.every(validTable) || !Array.isArray(nextOrders) || !nextOrders.every(o => validOrder(o) && o.clientId === session?.userId)) throw new Error('Datos de pedidos no verificables');
      setMenu(nextMenu); setTables(nextTables); setMyOrders(nextOrders); setFresh(true);
      return true;
    } catch (cause: any) {
      if (current()) { setFresh(false); setError(cause.message || 'No se pudo actualizar pedidos'); }
      return false;
    } finally { reading.current = false; if (current()) setLoading(false); }
  };
  useEffect(() => {
    void reload();
    const timer = setInterval(() => { void reload(); }, 3000);
    return () => clearInterval(timer);
  }, []);

  const run = async (shown: OrderCommand, resolution = false) => {
    if (!current() || !shown || !pending.ready || locked.current || reading.current) return false;
    if (isQuarantined(shown) && !resolution) return false;
    locked.current = true; setLoading(true); setError(''); setNotice('');
    try {
      const command = await pending.prepare(shown, resolution);
      if (!command || !current()) return false;
      const intent = (value: OrderCommand) => JSON.stringify([value.requestId, value.tableId, value.items.map(item => [item.productId, item.quantity]).sort((a, b) => String(a[0]).localeCompare(String(b[0])))]);
      if (isQuarantined(command) !== isQuarantined(shown) || (!isQuarantined(command) && intent(command) !== intent(shown))) throw new Error('Los parámetros del pendiente cambiaron; revisa la intención mostrada antes de actuar');
      invalidateBalance(session);
      let response: any, cancelled = false;
      if (resolution) {
        const result = await walletApi.resolveCommand(pendingId(command));
        if (!current()) return false;
        if (!result || typeof result !== 'object') throw new Error('Resolución no verificable');
        cancelled = result.state === 'cancelled' && Object.keys(result).length === 1;
        if (!cancelled && result.state !== 'completed') throw new Error('Resolución no verificable');
        response = result.response;
      } else response = await ordersApi.createOrder(command);
      if (!current()) return false;
      let latest: Order | null = null;
      if (!cancelled) {
        if (isQuarantined(command) || !acknowledgesOrder(command, response, session?.userId)) throw new Error('El acuse no confirma el pedido original y su propietario');
        latest = await ordersApi.getById(response.id);
        if (!current()) return false;
        if (!followsOrder(latest, response)) throw new Error('El pedido actual no concuerda con el acuse original');
      }
      if (!current() || !await reload(true) || !current()) throw new Error('No se pudo conciliar el estado actual');
      const wallet = await refreshBalance(session);
      if (!current()) return false;
      if (!wallet || wallet.userId !== session?.userId || !Number.isFinite(wallet.balance) || wallet.balance < 0) throw new Error('Saldo actual no verificable');
      await pending.finish(pendingId(command));
      if (!current()) return false;
      setLastOrder(latest);
      setNotice(cancelled ? 'Pedido cancelado definitivamente: ningún envío tardío podrá ejecutarlo.' : 'Pedido confirmado y estado actual conciliado.');
      return true;
    } catch (cause: any) {
      if (current()) { setError((cause.message || 'No confirmado') + '. Conserva el pendiente; si expiró la sesión, reautentica la misma cuenta.'); await pending.load(); }
      return false;
    } finally { locked.current = false; if (current()) setLoading(false); }
  };
  const placeOrder = async (tableId: string, cart: Record<string, number>) => {
    if (!current() || pending.pending || !pending.ready || locked.current || reading.current) return false;
    const items = Object.entries(cart).map(([productId, quantity]) => ({ productId, quantity })).sort((a, b) => a.productId.localeCompare(b.productId));
    return run({ tableId, items, requestId: crypto.randomUUID() });
  };
  return { menu, tables, myOrders, isLoading, error, notice, fresh, lastOrder, placeOrder, run, pending: pending.pending, pendingReady: pending.ready, storageError: pending.storageError, loadPending: pending.load, reload };
}
