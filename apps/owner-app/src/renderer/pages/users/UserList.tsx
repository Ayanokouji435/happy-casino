import { CreditAdjustment } from './CreditAdjustment';
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, Card, TouchInput, roleLabel } from "@happy-casino/ui";
import type { UserRole } from "@happy-casino/shared";
import { adminApi, type AdminUser } from "../../api/mock";
import {
  captureSession,
  isCurrentSession,
  useAuthStore,
} from "../../store/auth.store";
const MASTER_USER_ID = "00000000-0000-4000-8000-000000000001";
const ROLES: UserRole[] = ["CLIENT", "DEALER", "WAITER", "BARTENDER", "PIT_BOSS", "ACCOUNTANT", "MANAGER", "ADMIN"];

function UserSession({ actorId, actorRole }: { actorId: string; actorRole: UserRole }) {
  const session = useRef(captureSession()).current,
    mounted = useRef(true),
    sequence = useRef(0),
    busy = useRef(false);
  const [users, setUsers] = useState<AdminUser[]>([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [saving, setSaving] = useState(false),
    [success, setSuccess] = useState(""),
    [username, setUsername] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [confirmation, setConfirmation] = useState(""),
    [role, setRole] = useState<UserRole>("CLIENT");
  const current = () => mounted.current && isCurrentSession(session);
  const load = async () => {
    if (!current()) return;
    const request = ++sequence.current;
    setLoading(true);
    setError("");
    try {
      const rows = await adminApi.getUsers();
      if (current() && request === sequence.current) setUsers(rows);
    } catch (cause: any) {
      if (current() && request === sequence.current) {
        setUsers([]);
        setError(cause.message || "No se pudieron consultar usuarios");
      }
    } finally {
      if (current() && request === sequence.current) setLoading(false);
    }
  };
  useEffect(() => {
    mounted.current = true;
    void load();
    return () => {
      mounted.current = false;
      sequence.current++;
    };
  }, []);
  const toggle = async (user: AdminUser) => {
    if (!current() || busy.current) return;
    if (user.id === MASTER_USER_ID || user.id === actorId) return;
    if (actorRole === "MANAGER" && ["ADMIN", "MANAGER"].includes(user.role)) return;
    busy.current = true;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      await adminApi.toggleUserStatus(user.id, !user.isActive);
      if (!current()) return;
      await load();
    } catch (cause: any) {
      if (current())
        setError(
          cause.message ||
            "Estado sin confirmar: actualiza antes de reintentar",
        );
    } finally {
      busy.current = false;
      if (current()) setSaving(false);
    }
  };
  const createUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (actorRole !== "ADMIN" || !current() || busy.current) return;
    setError("");
    setSuccess("");
    if (username.trim().length < 3 || username.length > 64) {
      setError("El apodo debe tener entre 3 y 64 caracteres.");
      return;
    }
    if (password.length < 12 || new TextEncoder().encode(password).length > 72) {
      setError("La contraseña debe tener al menos 12 caracteres y un máximo de 72 bytes.");
      return;
    }
    if (password !== confirmation) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    busy.current = true;
    setSaving(true);
    try {
      await adminApi.createUser({ username: username.trim(), email: email.trim(), password, role });
      if (!current()) return;
      setUsername("");
      setEmail("");
      setPassword("");
      setConfirmation("");
      setRole("CLIENT");
      setSuccess("Usuario creado correctamente.");
      await load();
    } catch (cause: any) {
      if (current()) setError(cause.message || "No se pudo crear el usuario. Actualiza antes de reintentar.");
    } finally {
      busy.current = false;
      if (current()) setSaving(false);
    }
  };
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">Gestión de usuarios</h1>
        <Button type="button" variant="secondary" disabled={loading || saving} onClick={load}>Actualizar usuarios</Button>
      </header>
      {actorRole === "ADMIN" && (
        <Card className="p-4 sm:p-5">
          <h2 className="mb-4 text-lg font-semibold">Crear usuario</h2>
          <form onSubmit={createUser} className="grid items-end gap-4 sm:grid-cols-2">
            <TouchInput id="new-user-name" label="Apodo" autoComplete="off" required minLength={3} maxLength={64} value={username} onValue={setUsername} disabled={saving} />
            <TouchInput id="new-user-email" label="Correo" type="email" autoComplete="off" required maxLength={254} value={email} onValue={setEmail} disabled={saving} />
            <TouchInput id="new-user-password" label="Contraseña" type="password" autoComplete="new-password" required minLength={12} value={password} onValue={setPassword} disabled={saving} />
            <TouchInput id="new-user-confirmation" label="Confirmar contraseña" type="password" autoComplete="new-password" required value={confirmation} onValue={setConfirmation} disabled={saving} />
            <div className="flex flex-col gap-1.5">
              <label htmlFor="new-user-role" className="text-sm font-medium text-gray-400 ml-1">Rol</label>
              <select id="new-user-role" className="min-h-11 w-full rounded-lg border border-white/20 bg-[#141722] px-3 text-white scheme-dark focus-visible:outline-2 focus-visible:outline-casino-gold" value={role} onChange={(event) => setRole(event.target.value as UserRole)} disabled={saving}>
                {ROLES.map((option) => <option key={option} value={option}>{roleLabel(option)}</option>)}
              </select>
            </div>
            <Button type="submit" className="min-h-11 sm:justify-self-end" disabled={saving || loading}>Crear usuario</Button>
          </form>
        </Card>
      )}
      {loading && <p role="status" className="text-sm text-gray-300">Consultando usuarios…</p>}
      {success && <p role="status" className="rounded-xl border border-emerald-400/25 bg-emerald-400/10 p-3 text-sm text-emerald-200">{success}</p>}
      {error && <p role="alert" className="rounded-xl border border-red-400/25 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
      <section className="space-y-3" aria-labelledby="users-list-heading">
        <h2 id="users-list-heading" className="text-lg font-semibold">Usuarios registrados</h2>
        {!loading && !error && users.length === 0 && <p className="rounded-xl border border-white/10 p-4 text-sm text-gray-300">No hay usuarios registrados.</p>}
        {users.length > 0 && <Card className="divide-y divide-white/10">
          {users.map((user) => (
            <div key={user.id} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 px-4 py-3 sm:px-5">
              <div className="min-w-40 flex-1 break-all">
                <p className="font-semibold text-white">{user.username}</p>
                <p className="text-sm text-gray-400">{user.email}</p>
              </div>
              <div className="min-w-28 space-y-1 text-sm">
                <p className="font-medium text-gray-200">{roleLabel(user.role, user.id)}</p>
                <p className={user.isActive ? 'text-emerald-300' : 'text-gray-400'}>{user.isActive ? "Activo" : "Desactivado"}</p>
              </div>
              <p className="min-w-28 text-sm tabular-nums text-gray-300">{user.wallet ? `${user.wallet.balance.toFixed(2)} créditos demo` : "Sin billetera"}</p>
              {user.role === 'CLIENT' && user.wallet && user.isActive &&
                <CreditAdjustment actorId={actorId} user={user} reload={load} />}
              <div className="min-w-26">
              {user.id !== MASTER_USER_ID && user.id !== actorId &&
            !(actorRole === "MANAGER" && ["ADMIN", "MANAGER"].includes(user.role)) && (
              <Button
                size="sm"
                className="min-h-10"
                disabled={loading || saving}
                variant="secondary"
                onClick={() => toggle(user)}
              >
                {user.isActive ? "Desactivar" : "Activar"}
              </Button>
            )}
              </div>
            </div>
          ))}
        </Card>}
      </section>
    </div>
  );
}
export function UserList() {
  const user = useAuthStore((state) => state.user),
    generation = useAuthStore((state) => state.sessionGeneration);
  if (!user || !["ADMIN", "MANAGER"].includes(user.role))
    return (
      <p role="alert">
        No tienes permiso para consultar ni modificar personal.
      </p>
    );
  return <UserSession key={`${generation}:${user.id}`} actorId={user.id} actorRole={user.role} />;
}
