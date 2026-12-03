import { create } from "zustand";
import { persist } from "zustand/middleware";
import { authApi, setAuthToken, type User } from "@happy-casino/shared";
interface SessionSnapshot {
  userId: string;
  token: string;
  generation: number;
}
interface AuthState {
  user: User | null;
  token: string | null;
  sessionGeneration: number;
  isLoading: boolean;
  error: string | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
}
export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => {
      const begin = () => {
        const generation = get().sessionGeneration + 1;
        setAuthToken(null);
        set({
          user: null,
          token: null,
          sessionGeneration: generation,
          isLoading: true,
          error: null,
        });
        return generation;
      };
      return {
        user: null,
        token: null,
        sessionGeneration: 0,
        isLoading: false,
        error: null,
        login: async (username, password) => {
          const generation = begin();
          try {
            const { accessToken, user } = await authApi.login({
              username,
              password,
            });
            if (get().sessionGeneration !== generation) return;
            if (user.role === "CLIENT")
              throw new Error(
                "Esta aplicación requiere una cuenta de personal autorizada",
              );
            setAuthToken(accessToken);
            set({ user, token: accessToken, isLoading: false });
          } catch (cause: any) {
            if (get().sessionGeneration !== generation) return;
            set({
              error: cause.message || "Error de autenticación",
              isLoading: false,
            });
            throw cause;
          }
        },
        logout: () => {
          begin();
          set({ isLoading: false });
        },
      };
    },
    {
      name: "happy-casino-owner-auth",
      partialize: (state) => ({ user: state.user, token: state.token }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.sessionGeneration++;
          if (state.token === "mock-admin-token") {
            state.user = null;
            state.token = null;
          }
          setAuthToken(state.token);
        }
      },
    },
  ),
);
export function captureSession(): SessionSnapshot | null {
  const state = useAuthStore.getState();
  return state.user && state.token
    ? {
        userId: state.user.id,
        token: state.token,
        generation: state.sessionGeneration,
      }
    : null;
}
export function isCurrentSession(
  session: SessionSnapshot | null,
): session is SessionSnapshot {
  const state = useAuthStore.getState();
  return (
    !!session &&
    state.user?.id === session.userId &&
    state.token === session.token &&
    state.sessionGeneration === session.generation
  );
}
