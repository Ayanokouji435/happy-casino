import { useEffect, useState } from 'react';
import { apiRequest } from '@happy-casino/shared';
import { Button, Card, TouchInput } from '@happy-casino/ui';

type Machine = {
  serialNumber: string; section: string; name: string; number: number;
  lastPing: string; ipAddress: string | null; isActive: boolean; online: boolean;
};

export function Machines() {
  const [machines, setMachines] = useState<Machine[]>([]);
  const [name, setName] = useState('');
  const [section, setSection] = useState('');
  const [number, setNumber] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [version, refresh] = useState(0);

  useEffect(() => {
    let active = true;
    let timer: number;
    async function poll() {
      try {
        const rows = await apiRequest<Machine[]>('/machines', { signal: AbortSignal.timeout(8000) });
        if (active) { setMachines(rows); setOffline(false); }
      } catch { if (active) setOffline(true); }
      if (active) timer = window.setTimeout(poll, 10000);
    }
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [version]);

  useEffect(() => {
    if (!code) return;
    const timer = setTimeout(() => setCode(''), 300000);
    return () => clearTimeout(timer);
  }, [code]);

  async function update(machine?: Machine) {
    setBusy(true);
    setError('');
    try {
      if (machine) {
        await apiRequest('/machines/' + encodeURIComponent(machine.serialNumber) + '/status', {
          method: 'PATCH', body: JSON.stringify({ isActive: !machine.isActive }),
        });
      } else {
        setCode('');
        const result = await apiRequest<{ code: string }>('/machines/pairing', {
          method: 'POST', body: JSON.stringify({ name, section, number: Number(number) }),
        });
        setCode(result.code);
      }
      refresh(v => v + 1);
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  }

  return <section className="space-y-5">
    <h1 className="font-display text-3xl font-bold">Máquinas</h1>
    <p className="text-gray-300">Versión {document.querySelector<HTMLMetaElement>('meta[name="hc-version"]')?.content} · Para comprobar el monitor toca «Probar pantalla y conexión» al inicio de la caja.</p>
    <Card className="space-y-4 p-5">
      <h2 className="text-lg font-semibold">Vincular una caja</h2>
      <form className="grid items-end gap-4 md:grid-cols-2 xl:grid-cols-4" onSubmit={event => {
        event.preventDefault();
        void update();
      }}>
        <TouchInput label="Sección" required maxLength={80} value={section} onValue={setSection} />
        <TouchInput label="Número" type="number" required min={1} max={1000000} value={number} onValue={setNumber} />
        <TouchInput label="Nombre" required maxLength={100} value={name} onValue={setName} />
        <Button disabled={busy} type="submit">Generar código</Button>
      </form>
      <p className="text-sm text-gray-300">En la caja, abre Abrir-Caja.cmd e introduce el código de un solo uso. Para acceso directo por IP usa {location.origin}/kiosk.</p>
      {code && <div role="status" className="flex flex-wrap items-center gap-4">
        <strong className="text-2xl tracking-widest text-casino-gold">{code}</strong>
        Válido durante 5 minutos o hasta vincular.
        <Button variant="ghost" onClick={() => setCode('')}>Ocultar</Button>
      </div>}
    </Card>
    {error && <p role="alert">{error}</p>}
    <h2 className="text-xl font-semibold">Estado de sala · {machines.length}</h2>
    {offline ? <p role="alert">Sin conexión con el servidor. Reintentando…</p> :
    <div className="grid gap-4 xl:grid-cols-2">
      {machines.map(machine => <Card key={machine.serialNumber} className="space-y-3 break-words p-5">
        <p className="text-gray-400">{machine.section} · #{machine.number}</p>
        <h3 className="text-lg font-semibold">{machine.name}</h3>
        <strong className={machine.online ? 'text-emerald-300' : 'text-amber-300'}>
          {!machine.isActive ? 'En mantenimiento' : machine.online ? 'En línea' : 'Sin conexión'}
        </strong>
        <p className="text-sm text-gray-300">{machine.ipAddress} · Última señal {new Date(machine.lastPing).toLocaleString()}</p>
        <Button variant="secondary" disabled={busy} onClick={() => update(machine)}>
          {machine.isActive ? 'Poner en mantenimiento' : 'Reactivar'}
        </Button>
      </Card>)}
    </div>}
  </section>;
}
