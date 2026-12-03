import { contextBridge } from 'electron';
import { readApiTransportConfig } from '../../../../packages/shared/src/api/phase3-transport';

const transportConfig = readApiTransportConfig(process.argv);

contextBridge.exposeInMainWorld('__HAPPY_CASINO_TRANSPORT__', Object.freeze({
  getConfig: () => transportConfig,
}));

contextBridge.exposeInMainWorld('api', {
  ping: () => 'pong',
});
