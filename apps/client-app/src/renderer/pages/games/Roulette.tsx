import { useAuthStore } from '../../store/auth.store';
import { SimpleGame } from './SimpleGame';
export function Roulette() {
  const identity = useAuthStore(state => `${state.sessionGeneration}:${state.user?.id ?? ''}`);
  return <SimpleGame key={identity} gameId="roulette" />;
}
