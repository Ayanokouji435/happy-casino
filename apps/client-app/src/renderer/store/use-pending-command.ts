import { useEffect, useRef, useState } from 'react';
import { readPending, reservePending, clearPending, isQuarantined, pendingId } from './pending-command';

export function usePendingCommand<T>(key: string, current: () => boolean) {
  const [pending, setPending] = useState<T | null>(null);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState('');
  const revision = useRef(0);
  const load = async () => {
    if (!current()) return;
    const sequence = ++revision.current;
    try {
      const stored = await readPending<T>(key);
      if (current() && sequence === revision.current) {
        setPending(stored); setReady(true); setStorageError('');
        return stored;
      }
    } catch (error: any) { if (current() && sequence === revision.current) { setReady(false); setStorageError(error.message); } }
  };
  useEffect(() => { void load(); return () => { revision.current++; }; }, []);
  const prepare = async (candidate: T, resolutionOnly = false, existingOnly = false) => {
    revision.current++;
    const stored = existingOnly ? await readPending<T>(key) : await reservePending(key, candidate, resolutionOnly);
    if (!current()) return null;
    setPending(stored);
    if (!stored) throw new Error('El pendiente ya no está registrado en esta ventana. Revisa el historial');
    if (pendingId(stored) !== pendingId(candidate)) throw new Error('Otra ventana reservó una operación: revisa los parámetros mostrados y recupérala explícitamente');
    if (existingOnly && (isQuarantined(stored) !== isQuarantined(candidate) ||
      (!resolutionOnly && isQuarantined(stored)))) {
      throw new Error('El estado del pendiente cambió. Revisa los datos antes de continuar');
    }
    return stored;
  };
  const finish = async (id: string, matches?: (stored: T) => boolean) => {
    if (!current()) return;
    revision.current++;
    await clearPending<T>(key, id, matches && (stored => current() && matches(stored)));
    if (current()) await load();
  };
  return { pending, ready, storageError, load, prepare, finish };
}
