import { useAuthStore } from '../../store/auth.store';
import { SimpleGame } from './SimpleGame';
export function Slots() {
  const identity = useAuthStore(state => `${state.sessionGeneration}:${state.user?.id ?? ''}`);
  return <SimpleGame key={identity} gameId="slots" />;
}
