export const machineKey = 'happy-casino-machine';
export const kioskMode = location.pathname.replace(/\/$/, '') === '/kiosk' || !!localStorage.getItem(machineKey);
localStorage.removeItem('happy-casino-auth');
if (kioskMode) {
  if (localStorage.getItem(machineKey)) history.replaceState(null, '', '/login');
}
