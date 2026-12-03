import { useEffect, useState } from 'react';
import { Button, Card, Input } from '@happy-casino/ui';
import { useAuthStore } from '../store/auth.store';
import { useWalletStore } from '../store/wallet.store';
import { isQuarantined } from '../store/pending-command';
import { ArrowDownRight, ArrowUpRight, Wallet as WalletIcon } from 'lucide-react';

export function Wallet() {
  const identity = useAuthStore(state => `${state.sessionGeneration}:${state.user?.id ?? ''}`);
  return <WalletSession key={identity} />;
}
function WalletSession() {
  const user = useAuthStore(state => state.user);
  const balanceStatus = useAuthStore(state => state.balanceStatus);
  const { transactions = [], loadTransactions, loadPending, deposit, withdraw, recover, resolve, pending, pendingReady, isLoading, error: walletError } = useWalletStore(state => state);
  const [amount, setAmount] = useState('100');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { void loadTransactions(); void loadPending(); }, [loadTransactions, loadPending]);
  const recoverMovement = async (resolution = false) => { setError(null); try { if (pending) await (resolution ? resolve(pending) : recover(pending)); } catch (error: any) { setError(error.message); } };

  const handle = async (action: 'deposit' | 'withdraw') => {
    if (pending || !pendingReady) return;
    setError(null);
    const n = Number(amount);
    if (!n || n <= 0) { setError('Monto inválido'); return; }
    try {
      if (action === 'deposit') await deposit(n);
      else await withdraw(n);
    } catch (e: any) { setError(e.message || 'Error en la operación'); }
  };

  return (
    <div className="p-8 max-w-5xl mx-auto h-full overflow-y-auto">
      <h1 className="text-3xl font-display font-bold text-white mb-4">Billetera de demostración</h1>
      <p className="text-gray-400 mb-8">Solo créditos de demostración, sin valor monetario. Las recargas funcionan solo en desarrollo; reducir créditos no retira dinero real.</p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
        <Card className="col-span-1 md:col-span-2 p-8" glow="gold">
          <div className="flex items-center gap-4 mb-6">
            <div className="w-12 h-12 rounded-full bg-casino-gold/20 flex items-center justify-center">
              <WalletIcon size={24} className="text-casino-gold" />
            </div>
            <div>
              <p className="text-sm text-gray-400">Saldo Disponible</p>
              <h2 className="text-4xl font-bold text-gradient-gold">{balanceStatus === 'current' ? `${(user?.balance ?? 0).toFixed(2)} créditos` : 'Saldo sin actualizar'}</h2>
              {balanceStatus !== 'current' && <Button onClick={() => loadTransactions()} disabled={isLoading}>Actualizar saldo</Button>}
            </div>
          </div>

          {!pendingReady && <p role="status">Comprobando almacenamiento durable; no se enviarán movimientos.<Button onClick={() => loadPending()}>Volver a cargar pendientes</Button></p>}
          {pending && <div role="status"><p>{isQuarantined(pending) ? `Registro inválido en cuarentena (${pending.requestId}); no se permite reenviarlo.` : `Movimiento pendiente: ${pending.action === 'deposit' ? 'Recarga de prueba' : 'Reducción de créditos'} de ${pending.amount} créditos. Recuperar confirma exactamente esta acción e importe si no llegó anteriormente.`} Si expiró la sesión, reautentica la misma cuenta. Resolver recupera lo ya ejecutado o cancela atómicamente lo no ejecutado; no revierte movimientos confirmados.</p>{!isQuarantined(pending) && <Button onClick={() => recoverMovement()} disabled={isLoading || !pendingReady}>Recuperar movimiento pendiente</Button>}<Button onClick={() => recoverMovement(true)} disabled={isLoading || !pendingReady}>Resolver pendiente sin nueva ejecución</Button></div>}
          <div className="bg-black/30 p-4 rounded-xl border border-white/5 flex flex-col md:flex-row gap-4 items-end">
            <Input label="Monto" type="number" value={pending ? isQuarantined(pending) ? '' : String(pending.amount) : amount} disabled={isLoading || !!pending || !pendingReady} onChange={(e) => setAmount(e.target.value)} className="w-full md:w-40" />
            <div className="flex gap-2 w-full md:w-auto">
              <Button onClick={() => handle('deposit')} disabled={isLoading || !!pending || !pendingReady} className="flex-1 whitespace-nowrap">
                <ArrowDownRight size={18} className="mr-1" /> Recargar prueba
              </Button>
              <Button onClick={() => handle('withdraw')} variant="secondary" disabled={isLoading || !!pending || !pendingReady} className="flex-1 whitespace-nowrap">
                <ArrowUpRight size={18} className="mr-1" /> Reducir créditos
              </Button>
            </div>
          </div>
          {(error || walletError) && <p role="alert" className="text-casino-red text-sm mt-3">{error || walletError}</p>}
        </Card>
      </div>

      <h2 className="text-xl font-bold text-white mb-4">Historial de Movimientos</h2>
      {transactions.length === 0 ? (
        <div className="text-center p-10 border border-white/5 rounded-2xl bg-white/5">
          <p className="text-gray-400">No tienes movimientos aún.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {transactions.map((t) => (
            <Card key={t.id} className="p-4 flex justify-between items-center">
              <div className="flex items-center gap-4">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center ${t.amount >= 0 ? 'bg-casino-green/20 text-casino-green' : 'bg-casino-red/20 text-casino-red'}`}>
                  {t.amount >= 0 ? <ArrowDownRight size={20} /> : <ArrowUpRight size={20} />}
                </div>
                <div>
                  <p className="font-semibold text-white">{t.description || 'Transacción'}</p>
                  <p className="text-xs text-gray-400">{new Date(t.createdAt).toLocaleString()}</p>
                </div>
              </div>
              <div className={`font-bold text-lg ${t.amount >= 0 ? 'text-casino-green' : 'text-casino-red'}`}>
                {t.amount >= 0 ? '+' : ''}{t.amount}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}