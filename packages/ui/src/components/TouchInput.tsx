import { useRef, useState } from 'react';
import { Input, type InputProps } from './Input';
import { Button } from './Button';

// Dedicated terminals may have neither a physical keyboard nor the OS touch keyboard.
export function TouchInput({
  onValue,
  ...props
}: Omit<InputProps, 'onChange'> & { onValue: (text: string) => void }) {
  const touch = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState('');
  const [upper, setUpper] = useState(false);
  const [symbols, setSymbols] = useState(false);
  const number = props.type === 'number';
  const title = props.label || props['aria-label'] || 'Escribir';
  const keys = number
    ? ['123', '456', '789', '.0⌫']
    : symbols
      ? ['!@#$%&*()', '-_=+/?¿¡:', '.,;[]{}<>', 'áéíóúüñ|~', '^\\"\'\x60']
      : ['1234567890', 'qwertyuiop', 'asdfghjklñ', 'zxcvbnm._@'];
  function press(key: string) {
    if (key === '⌫') {
      setDraft(draft.slice(0, -1));
      return;
    }
    if (props.maxLength && draft.length >= props.maxLength) return;
    const next = draft + key;
    if (!number || /^\d*(\.\d{0,2})?$/.test(next)) setDraft(next);
  }
  function clear() {
    setDraft('');
    setUpper(false);
    setSymbols(false);
  }
  return (
    <>
      <Input
        {...props}
        inputMode="none"
        onChange={(e) => onValue(e.target.value)}
        // Wait for the synthesized click so it cannot strike a key in the new dialog.
        onPointerDown={e => { touch.current = e.pointerType !== 'mouse'; }}
        onClick={(e) => {
          if (
            !touch.current ||
            props.disabled ||
            props.readOnly ||
            e.currentTarget.matches(':disabled')
          )
            return;
          setDraft(String(props.value ?? ''));
          dialog.current?.showModal();
        }}
      />
      <dialog ref={dialog} aria-label={title} onClose={clear} className="touch-pad" data-number={number}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <strong>{title}</strong>
          <Button type="button" variant="ghost" onClick={() => dialog.current?.close()}>
            Cancelar
          </Button>
        </div>
        <div className="mb-3 flex min-h-14 items-center justify-between gap-3 rounded-lg bg-black/40 pl-4">
          <span className="min-w-0 overflow-hidden whitespace-nowrap text-right text-2xl tabular-nums">
            {props.type === 'password' ? '•'.repeat(draft.length) : draft}
          </span>
          <Button type="button" variant="ghost" onClick={() => setDraft('')}>
            Limpiar
          </Button>
        </div>
        {keys.map((row) => (
          <div key={row} className="key-row">
            {[...row].map((raw) => {
              const key = upper ? raw.toUpperCase() : raw;
              return (
                <button
                  type="button"
                  aria-label={key === '⌫' ? 'Borrar' : key}
                  key={key}
                  onClick={() => press(key)}
                >
                  {key}
                </button>
              );
            })}
          </div>
        ))}
        {!number && (
          <div className="key-row">
            <button type="button" aria-pressed={upper} onClick={() => setUpper(!upper)}>
              Mayús
            </button>
            <button type="button" onClick={() => setSymbols(!symbols)}>
              {symbols ? 'ABC' : '#+='}
            </button>
            <button type="button" onClick={() => press(' ')}>
              Espacio
            </button>
            <button type="button" aria-label="Borrar" onClick={() => press('⌫')}>
              ⌫
            </button>
          </div>
        )}
        <Button
          type="button"
          fullWidth
          className="mt-3"
          onClick={() => {
            const value = number && draft !== '' ? (draft === '.' ? '' : String(Number(draft))) : draft;
            if (!props.disabled) onValue(value);
            dialog.current?.close();
          }}
        >
          Aceptar
        </Button>
      </dialog>
    </>
  );
}
