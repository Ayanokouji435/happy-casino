import { useRef, useState } from 'react';
import { ApiError, apiRequest } from '@happy-casino/shared';
import { Button, TouchInput } from '@happy-casino/ui';
import type { AdminUser } from '../../api/mock';

type Adjustment = { amount: number; direction: 'add' | 'remove'; reason: string; requestId: string };

export function CreditAdjustment({ actorId, user, reload }: {
  actorId: string; user: AdminUser; reload: () => Promise<void>;
}) {
  const key = 'adjust:' + actorId + ':' + user.id;
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState<Adjustment | null>(() => JSON.parse(sessionStorage.getItem(key) || 'null'));
  const [draft, setDraft] = useState<Adjustment | null>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [direction, setDirection] = useState<Adjustment['direction']>('add');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const operation = pending || draft;

  async function confirm(input: Adjustment) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      sessionStorage.setItem(key, JSON.stringify(input));
      setPending(input);
      const result = await apiRequest<{ after: number }>('/admin/users/' + user.id + '/credits', {
        method: 'POST', body: JSON.stringify(input), signal: AbortSignal.timeout(30000),
      });
      sessionStorage.removeItem(key);
      setPending(null);
      setDraft(null);
      setAmount('');
      setReason('');
      setMessage('Ajuste confirmado. Saldo al aplicar el cambio · ' + result.after.toFixed(2));
      await reload();
    } catch (e) {
      if (e instanceof ApiError && [400, 403, 409].includes(e.status)) {
        sessionStorage.removeItem(key);
        setPending(null);
        setDraft(null);
        setMessage(e.message);
      } else {
        setMessage('Sin confirmación. Consulta Auditoría o reintenta el mismo ajuste.');
      }
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Button variant="secondary" onClick={() => { setMessage(''); setDraft(null); dialog.current?.showModal(); }}>
      {pending ? 'Ajuste pendiente' : 'Ajustar créditos'}
    </Button>
    <dialog ref={dialog} className="m-auto w-[min(440px,95vw)] space-y-4 rounded-2xl bg-[#171923] p-6 text-white backdrop:bg-black/75">
      <h2 className="break-all text-xl font-semibold">{user.username} · Créditos demo</h2>
      {message && <p role="status" className="text-casino-gold">{message}</p>}
      {operation ? <>
        <p className="break-words">{operation.direction === 'add' ? 'Sumar' : 'Restar'} {operation.amount.toFixed(2)} créditos · {operation.reason}</p>
        <Button fullWidth disabled={busy} onClick={() => confirm(operation)}>
          {busy ? 'Verificando…' : pending ? 'Reintentar ajuste' : 'Confirmar ajuste'}
        </Button>
      </> : <form className="space-y-4" onSubmit={event => {
        event.preventDefault();
        setMessage('');
        setDraft({ amount: Number(amount), reason: reason.trim(), direction, requestId: crypto.randomUUID() });
      }}>
        <div className="flex gap-3">{(['add', 'remove'] as const).map(value =>
          <Button key={value} type="button" aria-pressed={direction === value}
            variant={direction === value ? 'primary' : 'secondary'} onClick={() => setDirection(value)}>
            {value === 'add' ? 'Sumar' : 'Restar'}
          </Button>)}</div>
        <TouchInput type="number" label="Cantidad" min="0.01" step="0.01" required value={amount} onValue={setAmount} />
        <TouchInput label="Motivo" maxLength={160} required value={reason} onValue={setReason} />
        <Button fullWidth type="submit" disabled={reason.trim().length < 3}>Revisar ajuste</Button>
      </form>}
      <Button fullWidth variant="ghost" disabled={busy} onClick={() => dialog.current?.close()}>Cerrar</Button>
    </dialog>
  </>;
}
