import { kioskMode } from '../kioskMode';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Card, TouchInput } from '@happy-casino/ui';
import { useAuthStore } from '../store/auth.store';
import { Diamond } from 'lucide-react';

export function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const login = useAuthStore((s) => s.login);
  const isLoading = useAuthStore((s) => s.isLoading);
  const error = useAuthStore((s) => s.error);
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await login(username, password);
      const user = useAuthStore.getState().user;
      // Redirigir según el rol.
      if (user?.role === 'CLIENT') navigate('/lobby');
      else if (user?.role === 'PIT_BOSS') navigate('/admin/pit-boss');
      else if (user?.role === 'DEALER') navigate('/admin/dealer');
      else if (user?.role === 'BARTENDER' || user?.role === 'WAITER') navigate('/admin/orders');
      else navigate('/admin/dashboard');
    } catch {}
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-casino-black relative overflow-hidden">
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-casino-gold/10 rounded-full blur-[120px]" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-casino-red/10 rounded-full blur-[120px]" />
      
      <Card className="w-[400px] p-8 relative z-10" glow="gold">
        <div className="flex flex-col items-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-gold-gradient flex items-center justify-center mb-4 shadow-glow-gold">
            <Diamond size={32} className="text-black" />
          </div>
          <h1 className="text-3xl font-display font-bold text-white">Happy Casino</h1>
          <p className="text-gray-400 text-sm mt-1">Inicia sesión para continuar</p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <TouchInput label="Apodo" id="login-username" autoComplete={kioskMode ? 'off' : 'username'} autoCapitalize="none" value={username} onValue={setUsername} required />
          <TouchInput label="Contraseña" id="login-password" type="password" autoComplete={kioskMode ? 'off' : 'current-password'} value={password} onValue={setPassword} required />
          
          {error && <div className="text-sm text-casino-red bg-casino-red/10 p-3 rounded-lg border border-casino-red/20">{error}</div>}
          
          <Button type="submit" fullWidth disabled={isLoading} className="mt-2">
            {isLoading ? 'Entrando…' : 'Entrar al sistema'}
          </Button>
        </form>

        <p className="text-center text-sm text-gray-400 mt-6">
          ¿No tienes cuenta de jugador? <Link to="/register" className="text-casino-gold hover:underline">Regístrate</Link>
        </p>
      </Card>
    </div>
  );
}
