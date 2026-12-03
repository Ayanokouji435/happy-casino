import { useState } from 'react';
import { Card, Button } from '@happy-casino/ui';
import { Plus, Minus } from 'lucide-react';
import { useOrdersStore } from '../store/orders.store';
import { useAuthStore } from '../store/auth.store';
import { isQuarantined } from '../store/pending-command';

export function Bar() {
  const identity = useAuthStore(s => `${s.sessionGeneration}:${s.user?.id ?? ''}`);
  return <BarSession key={identity} />;
}
function BarSession() {
  const state = useOrdersStore();
  const [selectedTable, setSelectedTable] = useState('');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [inputError, setInputError] = useState('');
  const { pending } = state;
  const quarantine = isQuarantined(pending);
  const shownCart = pending && !quarantine ? Object.fromEntries(pending.items.map(i => [i.productId, i.quantity])) : cart;
  const shownTable = pending && !quarantine ? pending.tableId : selectedTable;
  const disabled = state.isLoading || !!pending || !state.pendingReady || !state.fresh;
  const totalCents = Object.entries(shownCart).reduce((sum, [id, qty]) => sum + Math.round((state.menu.find(p => p.id === id)?.price ?? 0) * 100) * Number(qty), 0);
  const handleOrder = async () => {
    if (disabled) return;
    if (!selectedTable || !Object.keys(cart).length) { setInputError('Selecciona mesa y al menos una bebida'); return; }
    setInputError('');
    if (await state.placeOrder(selectedTable, cart)) { setCart({}); setSelectedTable(''); }
  };
  return <div className="p-8 max-w-6xl mx-auto h-full overflow-y-auto">
    <h1 className="text-3xl font-display font-bold text-white mb-3">Bar & Bebidas</h1>
    <p className="text-gray-400 mb-5">Solo créditos de demostración, sin dinero real. El servidor confirma precio, existencias, cobro y estado; seguimiento por polling autenticado.</p>
    {!state.pendingReady && <div role="status">Comprobando almacenamiento durable; no se enviarán pedidos. <Button onClick={() => state.loadPending()}>Cargar pendientes</Button></div>}
    {(state.error || state.storageError || inputError) && <p role="alert" className="text-red-400">{state.error || state.storageError || inputError}</p>}
    {state.notice && <p role="status" className="text-green-400">{state.notice}</p>}
    {pending && <Card className="p-4 my-4">
      <p role="status">{quarantine ? `Registro en cuarentena: ${pending.requestId}. No se permite reenviarlo.` : `Pedido pendiente ${pending.requestId}, mesa ${pending.tableId}: ${JSON.stringify(pending.items)}.`} Reautentica la misma cuenta si expiró la sesión. Recuperar usa exactamente esos parámetros; Resolver recupera lo ejecutado o cancela atómicamente lo no ejecutado, sin revertir cobros confirmados.</p>
      {!quarantine && <Button disabled={state.isLoading || !state.pendingReady} onClick={() => state.run(pending)}>Recuperar pedido pendiente</Button>}
      <Button disabled={state.isLoading || !state.pendingReady} onClick={() => state.run(pending, true)}>Resolver pedido sin nueva ejecución</Button>
    </Card>}
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-5">
      <div className="lg:col-span-2 space-y-3"><h2 className="text-xl font-bold">Menú</h2>
        {state.menu.map(product => <Card key={product.id} className="p-4 flex justify-between items-center">
          <div><p>{product.name}</p><p className="text-gray-400">{product.category} · {product.price.toFixed(2)} créditos · stock {product.stock}</p></div>
          <div className="flex gap-3 items-center">
            {shownCart[product.id] ? <><button aria-label={`Quitar ${product.name}`} disabled={disabled} onClick={() => setCart(previous => { const next = { ...previous }; if (next[product.id] > 1) next[product.id]--; else delete next[product.id]; return next; })}><Minus size={18} /></button><span>{shownCart[product.id]}</span></> : null}
            <button aria-label={`Añadir ${product.name}`} disabled={disabled || (shownCart[product.id] ?? 0) >= Math.min(99, product.stock)} onClick={() => setCart(previous => ({ ...previous, [product.id]: (previous[product.id] ?? 0) + 1 }))}><Plus size={18} /></button>
          </div>
        </Card>)}
      </div>
      <div className="space-y-5"><Card className="p-5">
        <h2 className="text-xl font-bold mb-3">Tu pedido</h2>
        <label htmlFor="order-table">Mesa de entrega</label>
        <select id="order-table" value={shownTable} disabled={disabled} onChange={e => setSelectedTable(e.target.value)} className="w-full bg-black/50 border border-gray-500 rounded p-2 my-3">
          <option value="">-- Elige mesa --</option>{state.tables.map(table => <option key={table.id} value={table.id}>Mesa {table.number}</option>)}
        </select>
        {Object.entries(shownCart).map(([id, qty]) => <p key={id}>{qty}× {state.menu.find(p => p.id === id)?.name ?? id}</p>)}
        <p className="my-3">Estimación: {(totalCents / 100).toFixed(2)} créditos. Total definitivo del servidor.</p>
        <Button fullWidth onClick={handleOrder} disabled={disabled || !Object.keys(shownCart).length}>Realizar Pedido</Button>
      </Card><Card className="p-5"><h2 className="text-xl font-bold mb-3">Mis pedidos</h2>
        <p role="status">{state.fresh ? 'Estado actualizado por polling autenticado.' : 'Estado sin actualizar; revisa la conexión.'}</p>
        {state.myOrders.map(order => <div key={order.id} className="border-t border-white/10 py-3"><p>Mesa {order.table.number} · {order.status} · {order.total.toFixed(2)} créditos</p><p>{order.items.map(item => `${item.quantity}× ${item.product.name}`).join(', ')}</p></div>)}
        {state.lastOrder && <p>Último pedido conciliado: {state.lastOrder.id} · {state.lastOrder.status}</p>}
      </Card></div>
    </div>
  </div>;
}
