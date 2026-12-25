import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { refreshBalance, useAuthStore } from './store/auth.store';
import './index.css';

// A reload restores the session, but the cached balance is deliberately stale.
const session = useAuthStore.getState();
if (session.user?.role === 'CLIENT' && session.balanceStatus === 'stale') {
  void refreshBalance().catch(() => { /* Keep the unavailable indicator until a fresh read succeeds. */ });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
