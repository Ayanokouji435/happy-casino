import { useEffect, useRef, useState } from 'react';
import { OrderQueuePanel } from '@happy-casino/ui';
import { ordersApi, type Order, type OrderStatus } from '@happy-casino/shared';
import { useAuthStore, captureSession, isCurrentSession } from '../../../store/auth.store';

export function OrdersView() {
  const identity = useAuthStore(s => `${s.sessionGeneration}:${s.user?.id ?? ''}`);
  return <OrderQueue key={identity} />;
}
function OrderQueue() {
  const role = useAuthStore(s => s.user?.role);
  const session = useRef(captureSession()).current, mounted = useRef(true);
  const reading = useRef(false), changing = useRef(false);
  const [orders, setOrders] = useState<Order[]>([]), [loading, setLoading] = useState(false);
  const [mutating, setMutating] = useState(false), [fresh, setFresh] = useState(false), [error, setError] = useState('');
  const current = () => mounted.current && isCurrentSession(session);
  const reload = async (force = false) => {
    if (!current() || reading.current || (changing.current && !force)) return;
    reading.current = true; setLoading(true);
    try {
      const rows = await ordersApi.getActiveOrders();
      if (!current()) return;
      if (!Array.isArray(rows) || rows.some(o => !o || typeof o.id !== 'string' || !Array.isArray(o.items) || typeof o.total !== 'number' || !Number.isFinite(o.total) || !o.table || !['PENDING', 'PREPARING', 'READY'].includes(o.status))) throw new Error('Cola del servidor no verificable');
      setOrders(rows); setFresh(true); setError('');
    } catch (cause: any) {
      if (current()) { setFresh(false); setError(cause.message || 'No se pudo actualizar la cola'); if ([401, 403].includes(cause.status)) setOrders([]); }
    } finally { reading.current = false; if (current()) setLoading(false); }
  };
  useEffect(() => {
    mounted.current = true;
    void reload();
    const timer = setInterval(() => { void reload(); }, 3000);
    return () => { mounted.current = false; clearInterval(timer); };
  }, []);
  const update = async (id: string, status: OrderStatus) => {
    if (!current() || changing.current || reading.current) return;
    changing.current = true; setMutating(true); setError('');
    try {
      const ack = await ordersApi.updateStatus(id, status);
      if (!current()) return;
      if (!ack || ack.id !== id || ack.status !== status) throw new Error('Estado no confirmado; consulta la cola actual');
      await reload(true);
    } catch (cause: any) {
      if (current()) { setFresh(false); setError((cause.message || 'Estado no confirmado') + '. Actualiza para consultar el estado real; no se simulará éxito.'); if ([401, 403].includes(cause.status)) setOrders([]); }
    } finally { changing.current = false; if (current()) setMutating(false); }
  };
  return <OrderQueuePanel role={role} orders={orders} loading={loading} mutating={mutating} fresh={fresh} error={error} onRefresh={() => { void reload(); }} onUpdate={(id, status) => { void update(id, status); }} />;
}
