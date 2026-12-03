import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Card, Input } from '@happy-casino/ui';
import { useAuthStore } from '../store/auth.store';
import { Sparkles } from 'lucide-react';

export function Register() {
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [validationError, setValidationError] = useState('');
  const register = useAuthStore((s) => s.register);
  const isLoading = useAuthStore((s) => s.isLoading);
  const error = useAuthStore((s) => s.error);
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 12 || new TextEncoder().encode(password).length > 72) {
      setValidationError('La contraseña debe tener al menos 12 caracteres y un máximo de 72 bytes');
      return;
    }
    if (password !== confirmPassword) {
      setValidationError('Las contraseñas no coinciden');
      return;
    }
    setValidationError('');
    try {
      await register({ email, username, firstName, lastName, password, confirmPassword });
      navigate('/lobby');
    } catch {}
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-casino-black relative overflow-hidden px-4 py-6">
      <div className="absolute top-[-10%] right-[-10%] w-[40%] h-[40%] bg-casino-gold/10 rounded-full blur-[120px]" />
      
      <Card className="w-full max-w-[460px] p-6 sm:p-8 relative z-10" glow="gold">
        <div className="flex flex-col items-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-casino-panel border border-white/10 flex items-center justify-center mb-4 shadow-glow-gold">
            <Sparkles size={32} className="text-casino-gold" />
          </div>
          <h1 className="text-3xl font-display font-bold text-white">Crear Cuenta</h1>
          <p className="text-gray-400 text-sm mt-1">Únete y recibe un bono de bienvenida</p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <Input label="Apodo" id="register-username" autoComplete="username" autoCapitalize="none" value={username} onChange={(e) => setUsername(e.target.value)} required minLength={3} maxLength={64} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Nombre" id="register-first-name" autoComplete="given-name" value={firstName} onChange={(e) => setFirstName(e.target.value)} required maxLength={80} />
            <Input label="Apellidos" id="register-last-name" autoComplete="family-name" value={lastName} onChange={(e) => setLastName(e.target.value)} required maxLength={120} />
          </div>
          <Input label="Correo electrónico" id="register-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} />
          <Input label="Contraseña" id="register-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={12} />
          <p className="text-sm text-gray-400">Mínimo 12 caracteres y máximo 72 bytes.</p>
          <Input label="Confirmar contraseña" id="register-confirm-password" type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required minLength={12} />
          
          {(validationError || error) && <div role="alert" className="text-sm text-casino-red bg-casino-red/10 p-3 rounded-lg border border-casino-red/20">{validationError || error}</div>}
          
          <Button type="submit" fullWidth disabled={isLoading} className="mt-2">
            {isLoading ? 'Creando...' : 'Crear Cuenta'}
          </Button>
        </form>

        <p className="text-center text-sm text-gray-400 mt-6">
          ¿Ya tienes cuenta? <Link to="/login" className="text-casino-gold hover:underline">Inicia sesión</Link>
        </p>
      </Card>
    </div>
  );
}
