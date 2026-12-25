import { CabinetTest, localVersion, serverVersion } from './CabinetTest';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { apiFetch } from '@happy-casino/shared';
import { Button, Card, TouchInput } from '@happy-casino/ui';
import { machineKey } from './kioskMode';
import { useAuthStore } from './store/auth.store';
import { router } from './router';

type Grant = { serialNumber: string; machineToken: string; name: string };
type Status = 'checking' | 'online' | 'maintenance' | 'offline';

function Pair({ linked }: { linked: (grant: Grant) => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <form className="space-y-5" onSubmit={async event => {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await apiFetch('/machines/claim', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }), signal: AbortSignal.timeout(15000),
      });
      const result = await response.json();
      if (!response.ok) { setError(result.message); return; }
      const grant = { serialNumber: result.machine.serialNumber, name: result.machine.name, machineToken: result.machineToken };
      localStorage.setItem(machineKey, JSON.stringify(grant));
      await router.navigate('/login', { replace: true });
      linked(grant);
    } catch { setError('No se pudo vincular. Comprueba la conexión y el almacenamiento del navegador.'); }
    finally { setBusy(false); }
  }}>
    <h1 className="text-2xl font-bold">Vincular caja</h1>
    <p>Usa el código generado en Máquinas desde el panel de personal.</p>
    <TouchInput type="number" label="Código de 12 dígitos" value={code} onValue={setCode} />
    {error && <p role="alert">{error}</p>}
    <Button fullWidth disabled={busy || !/^\d{12}$/.test(code)}>Vincular</Button>
  </form>;
}

function IdleWarning({ reset }: { reset: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const last = useRef(Date.now());
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    function check() {
      const left = Math.ceil((last.current + 120000 - Date.now()) / 1000);
      if (left <= 0) { reset(); return; }
      if (left <= 20) {
        setSeconds(left);
        if (!dialog.current?.open) dialog.current?.showModal();
      }
    }
    function activity() {
      check();
      if (!dialog.current?.open) last.current = Date.now();
    }
    const timer = setInterval(check, 1000);
    document.addEventListener('visibilitychange', check);
    document.addEventListener('pointerdown', activity, true);
    document.addEventListener('keydown', activity, true);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      document.removeEventListener('pointerdown', activity, true);
      document.removeEventListener('keydown', activity, true);
    };
  }, [reset]);
  return <dialog ref={dialog} onCancel={event => event.preventDefault()}
    className="m-auto space-y-5 rounded-2xl bg-[#171923] p-8 text-center text-white backdrop:bg-black/90">
    <h2 className="text-2xl font-bold">¿Sigues aquí?</h2>
    <p>La caja volverá al inicio en {seconds} s.</p>
    <Button fullWidth onClick={() => { last.current = Date.now(); dialog.current?.close(); }}>Continuar</Button>
    <Button fullWidth variant="secondary" onClick={reset}>Cerrar sesión</Button>
  </dialog>;
}

function enterFullscreen() {
  if (document.fullscreenEnabled && !document.fullscreenElement)
    void document.documentElement.requestFullscreen().catch(() => {
      // Browsers without automatic fullscreen permission require a tap.
    });
}

export function Kiosk({ children }: { children: ReactNode }) {
  useEffect(() => {
    enterFullscreen();
    document.addEventListener('click', enterFullscreen, { once: true });
    return () => document.removeEventListener('click', enterFullscreen);
  }, []);
  const [grant, setGrant] = useState<Grant | null>(() => JSON.parse(localStorage.getItem(machineKey) || 'null'));
  const [status, setStatus] = useState<Status>('checking');
  const [testing, setTesting] = useState(false);
  const [started, setStarted] = useState(false);
  const reset = useRef(() => {
    useAuthStore.getState().logout();
    setStarted(false);
    void router.navigate('/login', { replace: true });
  }).current;

  useEffect(() => {
    if (!grant) return;
    let active = true;
    let timer: number;
    async function ping(device: Grant) {
      let next: Status = 'offline';
      try {
        const response = await apiFetch('/machines/' + encodeURIComponent(device.serialNumber) + '/ping', {
          method: 'POST', headers: { Authorization: 'Bearer ' + device.machineToken },
          signal: AbortSignal.timeout(8000),
        });
        if (!active) return;
        if (response.status === 401) {
          reset();
          localStorage.removeItem(machineKey);
          setGrant(null);
          setStatus('checking');
          return;
        }
        if (response.status === 403) next = 'maintenance';
        if (response.ok) {
          const { machineToken } = await response.json();
          if (!active) return;
          if (machineToken) {
            device = { ...device, machineToken };
            localStorage.setItem(machineKey, JSON.stringify(device));
          }
          next = 'online';
        }
      } catch { /* Retry while the cabinet is locked. */ }
      if (!active) return;
      if (next !== 'online') reset();
      setStatus(next);
      timer = window.setTimeout(() => ping(device), next === 'online' ? 15000 : 5000);
    }
    void ping(grant);
    return () => { active = false; clearTimeout(timer); };
  }, [grant, reset]);

  // Only reload a linked, idle cabinet. Never interrupt a session or a touch test.
  useEffect(() => {
    if (!grant || started || testing || status !== 'online' || !localVersion) return;
    let active = true;
    async function check() {
      try {
        const remote = await serverVersion();
        if (active && remote !== localVersion && !useAuthStore.getState().user) location.reload();
      } catch { /* The independent heartbeat handles network loss. */ }
    }
    const timer = setInterval(check, 60000);
    void check();
    return () => { active = false; clearInterval(timer); };
  }, [grant, started, testing, status]);

  if (testing) return <CabinetTest close={() => setTesting(false)} />;
  if (grant && status === 'online' && started)
    return <>{children}<IdleWarning reset={reset} /></>;

  return <main className="grid h-dvh place-items-center overflow-auto p-6">
    <Card glow="gold" className="w-full max-w-md space-y-6 break-words p-8 text-center">
      <p className="font-display text-3xl font-bold text-casino-gold">Happy Casino</p>
      {!grant ? <Pair linked={setGrant} /> : <>
        <h1 className="text-xl font-semibold">{grant.name}</h1>
        {status === 'online' ? <Button size="lg" fullWidth onClick={() => {
          enterFullscreen();
          setStarted(true);
        }}>Toca para comenzar</Button> :
        <p role="status">{{ checking: 'Conectando…', maintenance: 'En mantenimiento', offline: 'Sin conexión. Reconectando…' }[status]}</p>}
      </>}
      <Button variant="ghost" fullWidth onClick={() => setTesting(true)}>Probar pantalla y conexión</Button>
      <p className="text-sm text-gray-400">Versión {localVersion}</p>
    </Card>
  </main>;
}
