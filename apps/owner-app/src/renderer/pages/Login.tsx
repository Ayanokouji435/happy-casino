import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, LockKeyhole, ShieldCheck } from 'lucide-react';
import { Button, Card, Input } from '@happy-casino/ui';
import { useAuthStore } from '../store/auth.store';

export function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const login = useAuthStore((state) => state.login);
  const isLoading = useAuthStore((state) => state.isLoading);
  const error = useAuthStore((state) => state.error);
  const navigate = useNavigate();

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      await login(username.trim(), password);
      if (useAuthStore.getState().user) navigate('/', { replace: true });
    } catch {
      // The store exposes the message beside the form.
    }
  };

  return (
    <main className="h-screen w-full overflow-y-auto bg-casino-black px-4 py-10 text-white sm:px-6 lg:py-16">
      <div className="mx-auto flex min-h-[calc(100vh-5rem)] w-full max-w-md flex-col justify-center lg:min-h-[calc(100vh-8rem)]">
        <div className="mb-8 flex items-center gap-3">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl border border-casino-gold/30 bg-casino-gold/10 text-casino-gold">
            <ShieldCheck size={25} strokeWidth={1.8} aria-hidden="true" />
          </div>
          <div>
            <p className="font-display text-xl font-bold tracking-wide">Happy Casino</p>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-casino-gold">Panel de personal</p>
          </div>
        </div>

        <Card glow="gold" className="w-full p-6 shadow-2xl shadow-black/30 sm:p-8">
          <div className="mb-7">
            <div className="mb-4 flex size-10 items-center justify-center rounded-xl bg-white/5 text-casino-gold">
              <LockKeyhole size={20} strokeWidth={1.8} aria-hidden="true" />
            </div>
            <h1 className="font-display text-3xl font-bold leading-tight">Acceso del personal</h1>
            <p className="mt-2 text-sm leading-relaxed text-gray-400">Inicia sesión para entrar a las herramientas de tu función.</p>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-5">
            <Input label="Apodo" id="login-username" autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={(event) => setUsername(event.target.value)} required aria-invalid={Boolean(error)} aria-describedby={error ? 'login-error' : undefined} />
            <Input label="Contraseña" id="login-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required aria-invalid={Boolean(error)} aria-describedby={error ? 'login-error' : undefined} />
            {error && <p id="login-error" role="alert" className="rounded-lg border border-casino-red/30 bg-casino-red/10 px-3 py-2.5 text-sm text-red-200">{error}</p>}
            <Button type="submit" fullWidth disabled={isLoading} className="min-h-11 gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-casino-gold">
              {isLoading ? 'Entrando…' : 'Entrar al panel'}
              {!isLoading && <ArrowRight size={18} aria-hidden="true" />}
            </Button>
          </form>
        </Card>
        <p className="mt-6 text-center text-xs text-gray-500">Acceso exclusivo para personal autorizado</p>
      </div>
    </main>
  );
}
