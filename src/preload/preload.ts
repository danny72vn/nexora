// Minimal, typed bridge. The renderer has no Node access; it can only call whitelisted main methods.
import { contextBridge, ipcRenderer, webUtils } from 'electron';

contextBridge.exposeInMainWorld('nexora', {
  invoke: (method: string, ...args: unknown[]) => ipcRenderer.invoke('nexora:invoke', method, ...args),
  on: (cb: (channel: string, payload: unknown) => void) => {
    const h = (_e: unknown, channel: string, payload: unknown) => cb(channel, payload);
    ipcRenderer.on('nexora:event', h);
    return () => ipcRenderer.removeListener('nexora:event', h);
  },
  pathForFile: (f: File) => webUtils.getPathForFile(f),
  platform: process.platform,
});
