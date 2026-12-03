import { Button } from './components/Button';
import { Card } from './components/Card';
import type { Order, OrderStatus } from '@happy-casino/shared';

interface OrderQueuePanelProps {
  role?: string;
  orders: Order[];
  loading: boolean;
  mutating: boolean;
  fresh: boolean;
  error: string;
  onRefresh: () => void;
  onUpdate: (id: string, status: OrderStatus) => void;
}

const stages: { status: OrderStatus; title: string; description: string; empty: string; next: OrderStatus; action: string }[] = [
  { status: 'PENDING', title: 'Pendientes', description: 'Pedidos nuevos', empty: 'No hay pedidos por preparar.', next: 'PREPARING', action: 'Preparar' },
  { status: 'PREPARING', title: 'Preparando', description: 'Pedidos en curso', empty: 'No hay pedidos en preparación.', next: 'READY', action: 'Marcar listo' },
  { status: 'READY', title: 'Listos para entregar', description: 'Esperan al personal de servicio', empty: 'No hay pedidos listos para entregar.', next: 'DELIVERED', action: 'Entregar' },
];

export function OrderQueuePanel({ role, orders, loading, mutating, fresh, error, onRefresh, onUpdate }: OrderQueuePanelProps) {
  const kitchen = ['ADMIN', 'MANAGER', 'BARTENDER'].includes(role ?? '');
  const service = ['ADMIN', 'MANAGER', 'WAITER'].includes(role ?? '');
  const visibleStages = stages.filter(stage => stage.status === 'READY' ? kitchen || service : kitchen);
  const gridClass = visibleStages.length === 1 ? 'grid-cols-1' : visibleStages.length === 2 ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1 md:grid-cols-2 2xl:grid-cols-3';

  return (
    <section className="text-white">
      <div className="mx-auto max-w-[1680px]">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-5 border-b border-white/10 pb-6">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-casino-gold">Bar y servicio</p>
            <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Pedidos activos</h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-gray-400">{kitchen ? 'Consulta las mesas, prepara los pedidos y confirma cada paso del servicio.' : 'Consulta los pedidos listos y confirma su entrega en cada mesa.'}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <p role="status" className={`rounded-full border px-3 py-2 text-xs font-semibold ${fresh ? 'border-casino-green/40 bg-casino-green/10 text-emerald-300' : 'border-amber-500/40 bg-amber-500/10 text-amber-200'}`}>
              {fresh ? 'Pedidos actualizados' : loading ? 'Actualizando pedidos…' : 'Estado sin confirmar'}
            </p>
            <Button variant="secondary" className="min-h-11" disabled={loading || mutating} onClick={onRefresh}>
              {loading ? 'Actualizando…' : 'Actualizar'}
            </Button>
          </div>
        </header>

        {error && <div role="alert" className="mb-6 rounded-xl border border-casino-red/40 bg-casino-red/10 px-4 py-3 text-sm leading-relaxed text-red-200">{error}</div>}

        <div className={`grid items-start gap-5 ${gridClass}`}>
          {visibleStages.map(stage => {
            const stageOrders = orders.filter(order => order.status === stage.status);
            const canAdvance = stage.status !== 'READY' || service;
            return (
              <section key={stage.status} aria-label={stage.title} className="min-w-0 rounded-2xl border border-white/10 bg-white/[0.025] p-3 sm:p-4">
                <div className="mb-4 flex items-start justify-between gap-3 px-1 pt-1">
                  <div>
                    <h2 className="text-lg font-bold text-white">{stage.title}</h2>
                    <p className="mt-1 text-xs text-gray-400">{stage.description}</p>
                  </div>
                  <span className="flex h-9 min-w-9 items-center justify-center rounded-xl border border-casino-gold/30 bg-casino-gold/10 px-2 text-sm font-bold text-casino-gold" aria-label={`${stageOrders.length} pedidos`}>
                    {stageOrders.length}
                  </span>
                </div>
                <div className="space-y-3">
                  {stageOrders.length === 0 && (
                    <div className="rounded-xl border border-dashed border-white/15 px-5 py-9 text-center">
                      <p className="text-sm font-medium text-gray-300">{stage.empty}</p>
                    </div>
                  )}
                  {stageOrders.map(order => (
                    <Card key={order.id} className="p-4 sm:p-5">
                      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-white/10 pb-4">
                        <div>
                          <p className="text-xs font-bold uppercase tracking-widest text-gray-400">Mesa</p>
                          <h3 className="mt-1 font-display text-2xl font-bold text-white">{order.table.number}</h3>
                        </div>
                        <div className="text-right">
                          <p className="text-xs font-medium text-gray-400" title={`Pedido ${order.id}`}>Pedido · {order.id.slice(-6).toUpperCase()}</p>
                          <span className="sr-only">Identificador completo del pedido: {order.id}</span>
                          <p className="mt-1 text-sm font-semibold text-casino-gold">{order.total.toFixed(2)} créditos</p>
                        </div>
                      </div>
                      <div className="py-4">
                        <p className="mb-2 text-xs font-bold uppercase tracking-widest text-gray-400">Productos</p>
                        <ul className="space-y-2" aria-label={`Productos del pedido ${order.id}`}>
                          {order.items.map(item => (
                            <li key={item.id} className="flex items-start gap-3 text-sm leading-snug">
                              <span className="flex min-w-8 items-center justify-center rounded-md bg-white/10 px-1.5 py-1 font-bold text-white">{item.quantity}×</span>
                              <span className="pt-1 text-gray-200">{item.product.name}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      {canAdvance && (
                        <Button fullWidth className="min-h-11" disabled={loading || mutating || !fresh} onClick={() => onUpdate(order.id, stage.next)} aria-label={`${stage.action}, mesa ${order.table.number}, pedido ${order.id}`}>
                          {stage.action}
                        </Button>
                      )}
                    </Card>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
        <p className="mt-6 text-xs text-gray-500">Pedidos de demostración · Créditos sin valor monetario</p>
      </div>
    </section>
  );
}
