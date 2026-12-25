import { useEffect, useState } from 'react';
import { apiFetch } from '@happy-casino/shared';
import { Button, TouchInput } from '@happy-casino/ui';

export const localVersion = document.querySelector<HTMLMetaElement>('meta[name="hc-version"]')?.content;

export async function serverVersion(): Promise<string> {
  const response = await apiFetch('/version', { cache: 'no-store', signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error('Servidor sin respuesta');
  const data = await response.json();
  if (!data?.version || typeof data.version !== 'string') throw new Error('Versión no disponible');
  return data.version;
}

const points = ['Superior izquierda', 'Superior centro', 'Superior derecha',
  'Izquierda', 'Centro', 'Derecha', 'Inferior izquierda', 'Inferior centro', 'Inferior derecha'];

export function CabinetTest({ close }: { close: () => void }) {
  const [hits, setHits] = useState<number[]>([]);
  const [network, setNetwork] = useState('');
  const [connected, setConnected] = useState(false);
  const [digits, setDigits] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [hint, setHint] = useState('');
  const [size, setSize] = useState([innerWidth, innerHeight]);
  useEffect(() => {
    let active = true;
    const begin = performance.now();
    setNetwork('Comprobando conexión…');
    setConnected(false);
    serverVersion().then(version => {
      if (!active) return;
      setConnected(version === localVersion);
      setNetwork('Servidor ' + version + ' · ' + Math.round(performance.now() - begin) + ' ms' +
        (version === localVersion ? '' : ' · Actualiza la caja'));
    }).catch(() => { if (active) setNetwork('Sin respuesta del servidor'); });
    return () => { active = false; };
  }, [attempt]);
  useEffect(() => {
    const resize = () => { setSize([innerWidth, innerHeight]); setHits([]); };
    const timer = setTimeout(close, 180000);
    window.addEventListener('resize', resize);
    return () => { window.removeEventListener('resize', resize); clearTimeout(timer); };
  }, [close]);
  const passed = hits.length === 9 && connected && digits === '2580';
  return <main className="grid h-dvh grid-rows-[auto_1fr] gap-3 overflow-auto bg-[#090e19] p-3">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <strong>Prueba de caja · {size.join(' × ')} px · {hits.length}/9</strong>
      <Button variant="secondary" onClick={close}>Volver a la caja</Button>
    </header>
    {hits.length < 9 ? <section className="grid min-h-80 grid-cols-3 grid-rows-3 gap-2">
      {points.map((name,i) => <div key={name} className="relative flex items-center justify-center">
        <button aria-label={name} aria-pressed={hits.includes(i)} style={{
          position:'absolute', left: i%3 === 0 ? 0 : undefined, right: i%3 === 2 ? 0 : undefined,
          top: i < 3 ? 0 : undefined, bottom: i > 5 ? 0 : undefined, touchAction:'none',
        }} className="size-20 rounded-full border-4 border-casino-gold bg-casino-gold/10 text-2xl font-bold aria-pressed:border-emerald-300 aria-pressed:bg-emerald-900"
          onPointerDown={event => {
            if (event.pointerType !== 'touch') { setHint('Usa el dedo en la pantalla'); return; }
            setHint('');
            setHits(prev => prev.includes(i) ? prev : [...prev, i]);
          }}>{hits.includes(i) ? '✓' : i + 1}</button>
        {i === 4 && <span className="absolute top-[calc(50%+44px)] text-center text-sm">{hint || 'Toca los nueve círculos'}</span>}
      </div>)}
    </section> : <section className="m-auto w-full max-w-md space-y-5 rounded-2xl border border-white/15 bg-white/5 p-6">
      <h1 className="text-2xl font-bold">{passed ? 'Prueba completada' : 'Comprueba el teclado'}</h1>
      <p>Pantalla · 9 zonas detectadas</p>
      <p role="status">{network}</p>
      <TouchInput type="number" label="Escribe 2580" value={digits} onValue={setDigits} />
      <p>{digits === '2580' ? 'Teclado correcto' : 'Introduce los cuatro dígitos en orden.'}</p>
      <Button variant="secondary" onClick={() => setAttempt(a => a+1)}>Comprobar conexión</Button>
      <Button fullWidth onClick={close}>Terminar</Button>
    </section>}
  </main>;
}
