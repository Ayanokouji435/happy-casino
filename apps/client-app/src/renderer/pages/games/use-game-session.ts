import { useEffect, useRef } from 'react';
import { captureSession, isCurrentSession } from '../../store/auth.store';

// Used inside a component keyed by session generation, so a new login gets fresh UI state.
export function useGameSession() {
  const session = useRef(captureSession()).current;
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  return { session, current: () => mounted.current && isCurrentSession(session) };
}
