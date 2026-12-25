import { API_URL, arcade, isArcade } from '@happy-casino/shared';
import { creditCents, isNumberSet } from './demo-bet';
import { isVideoPokerCommand } from './video-poker';

// IndexedDB is shared by windows of this app/profile and survives window/app restart.
// Every read-reserve/compare-delete is ONE strict readwrite transaction. No credentials.
const databaseName = 'happy-casino-pending-v1';
let database: Promise<IDBDatabase> | undefined;
function open(): Promise<IDBDatabase> {
  return database ??= new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('Almacenamiento durable no disponible; no se enviará la operación')); return; }
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('commands', { keyPath: 'key' });
    request.onerror = request.onblocked = () => reject(new Error('No se puede abrir el almacenamiento durable; cierra otras versiones y reintenta'));
    request.onsuccess = () => { request.result.onversionchange = () => request.result.close(); resolve(request.result); };
  });
}
export function pendingId(command: any): string { return command?.requestId ?? command?.input?.requestId; }
export const isQuarantined = (command: any): boolean => command?.quarantined === true;
const validId = (value: any): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{8,100}$/.test(value);
function validate(key: string, value: any) {
  const context = /^casino:(.+):(wallet|slots|roulette|blackjack|dice|keno|videopoker|arcade-[a-z]+|dealer|pitboss|bar):pending$/.exec(key);
  const exact = (object: any, names: string[]) => object && typeof object === 'object' && !Array.isArray(object) && Object.keys(object).every(name => names.includes(name));
  const amount = (n: any, min: number, max: number) => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max && Math.abs(Math.round(n * 100) - n * 100) <= Number.EPSILON * Math.max(1, n * 100) * 2;
  const id = (v: any) => typeof v === 'string' && /^[a-zA-Z0-9_-]{8,100}$/.test(v);
  let valid = !!context && id(pendingId(value));
  const scope = context?.[2];
  if (scope?.startsWith('arcade-')) {
    const gameId=scope.slice(7);
    const game=arcade.find(g=>g.id===gameId);
    valid &&= !!game && isArcade(gameId) && value.gameId===gameId &&
      ('amount' in value
      ? exact(value,['gameId','amount','choice','requestId']) && amount(value.amount,1,100) &&
        Number.isInteger(value.choice) && value.choice>=0 && value.choice<Math.max(1,game.choices.length)
      : exact(value,['gameId','roundId','version','move','requestId']) && id(value.roundId) &&
        Number.isSafeInteger(value.version) && value.version>=0 && typeof value.move==='string' && value.move.length<=40);
  }
  else if (scope === 'wallet') valid &&= exact(value, ['action','amount','requestId']) && ['deposit','withdraw'].includes(value.action) && amount(value.amount, .01, 10_000_000_000);
  else if (scope === 'bar') {
    const entity = (v: any) => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(v);
    valid &&= exact(value, ['tableId','items','requestId']) && entity(value.tableId) && Array.isArray(value.items) && value.items.length >= 1 && value.items.length <= 50;
    if (valid) valid &&= value.items.every((item: any) => exact(item, ['productId','quantity']) && entity(item.productId) && Number.isSafeInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 99) && new Set(value.items.map((item: any) => item.productId)).size === value.items.length;
  }
  else if (scope === 'dealer' || scope === 'pitboss') {
    const entity = (v: any) => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(v);
    valid &&= entity(value.tableId);
    if (scope === 'dealer') valid &&= value.kind === 'start' ? exact(value, ['kind','tableId','requestId']) : value.kind === 'finish' && exact(value, ['kind','tableId','roundId','version','requestId']) && entity(value.roundId) && Number.isSafeInteger(value.version) && value.version >= 0;
    else valid &&= value.kind === 'assign' ? exact(value, ['kind','tableId','dealerId','requestId']) && (value.dealerId === null || entity(value.dealerId)) : value.kind === 'recover' && exact(value, ['kind','tableId','roundId','reason','requestId']) && entity(value.roundId) && typeof value.reason === 'string' && value.reason.trim().length >= 5 && value.reason.length <= 200 && !/[\x00-\x1f]/.test(value.reason);
  }
  else if (scope === 'blackjack') valid &&= value?.kind === 'start' ? exact(value,['kind','input']) && exact(value.input,['gameId','amount','requestId']) && value.input.gameId === 'blackjack' && amount(value.input.amount,5,1000) : value?.kind === 'action' && exact(value,['kind','roundId','input']) && typeof value.roundId === 'string' && value.roundId.length > 0 && value.roundId.length <= 100 && exact(value.input,['action','version','requestId']) && ['hit','stand'].includes(value.input.action) && Number.isSafeInteger(value.input.version) && value.input.version >= 0;
  else if (scope === 'videopoker') valid &&= isVideoPokerCommand(value);
  else if (scope === 'dice' || scope === 'keno') {
    valid &&= exact(value, ['gameId', 'amount', 'requestId', scope === 'dice' ? 'pick' : 'numbers'])
      && value.gameId === scope && validId(value.requestId) && (creditCents(value.amount) ?? 0) > 0
      && (scope === 'dice' ? value.pick === 'low' || value.pick === 'high' : isNumberSet(value.numbers));
  }
  else valid &&= exact(value,['gameId','amount','requestId',...(scope === 'roulette' ? ['color'] : [])]) && value.gameId === scope && amount(value.amount,1,scope === 'slots' ? 100 : 500) && (scope !== 'roulette' || ['red','black'].includes(value.color));
  if (!valid) throw new Error('Pendiente inválido o dañado: no se enviará ni se borrará. Requiere recuperar el registro original o soporte');
}
type RecordValue = { key: string; origin: string; scope: string; version: number; command: any };
async function transaction<T>(key: string, action: (stored: any, store: IDBObjectStore, physicalKey: string) => T): Promise<T> {
  const db = await open(), physicalKey = JSON.stringify([API_URL, key]);
  return new Promise((resolve, reject) => {
    const tx = db.transaction('commands', 'readwrite', { durability: 'strict' });
    const store = tx.objectStore('commands');
    const request = store.get(physicalKey);
    let result: T, failure: unknown;
    request.onsuccess = () => {
      try {
        const record = request.result as RecordValue | undefined;
        if (record && (record.key !== physicalKey || record.origin !== API_URL || record.scope !== key || record.version !== 1)) throw new Error('Registro durable incompatible; no se enviará la operación');
        // One-time, conservative upgrade of a still-open pre-durable window.
        const legacyText = typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(key);
        const legacy = legacyText ? JSON.parse(legacyText) : null;
        if (legacy && API_URL !== 'http://localhost:3000/api') throw new Error('El entorno del pendiente heredado no es verificable; no se enviará en otra API');
        if (record && legacy && pendingId(record.command) !== pendingId(legacy)) throw new Error('Conflicto entre pendientes heredados; conservar ambos y solicitar soporte');
        let command = record?.command ?? legacy;
        if (command) {
          try { validate(key, command); }
          catch (error) {
            if (!validId(pendingId(command))) throw error;
            // A damaged payload must NEVER be replayed. Preserve only the identity
            // needed for atomic cancellation/resolution; drop arbitrary sensitive fields.
            command = { quarantined: true, requestId: pendingId(command) };
          }
        }
        if (command && (!record || isQuarantined(command))) store.put({ key: physicalKey, origin: API_URL, scope: key, version: 1, command });
        result = action(command, store, physicalKey);
      } catch (error) { failure = error; tx.abort(); }
    };
    tx.oncomplete = () => {
      // Durable commit came first; legacy cleanup failure must not discard it.
      try { if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(key); } catch { /* durable record remains */ }
      resolve(result);
    };
    tx.onerror = tx.onabort = () => reject(failure || new Error('No se pudo confirmar la persistencia durable; no se enviará una operación nueva'));
  });
}
export function readPending<T>(key: string): Promise<T | null> { return transaction(key, stored => stored ?? null); }
export function reservePending<T>(key: string, candidate: T, resolutionOnly = false): Promise<T> {
  if (!(resolutionOnly && isQuarantined(candidate) && validId(pendingId(candidate)))) validate(key, candidate);
  return transaction(key, (stored, store, physicalKey) => {
    if (stored) return stored;
    store.put({ key: physicalKey, origin: API_URL, scope: key, version: 1, command: candidate });
    return candidate;
  }).then(stored => {
    if (isQuarantined(stored) && !resolutionOnly) throw new Error('Registro en cuarentena: solo se permite resolverlo sin nueva ejecución');
    return stored;
  });
}
export function clearPending<T>(key: string, requestId: string, canClear?: (stored: T) => boolean): Promise<void> {
  return transaction(key, (stored, store, physicalKey) => {
    if (!stored || pendingId(stored) !== requestId) return;
    if (canClear && !canClear(stored)) throw new Error('El pendiente cambió antes de confirmar su resolución');
    store.delete(physicalKey);
  });
}
