/**
 * The only bridge between the UI and the filesystem. Context isolation is on
 * and node integration is off in the renderer; everything goes through here.
 */
import { contextBridge, ipcRenderer } from 'electron';
import { CHANNELS, type VeApi } from './ipc.js';

const api: VeApi = {
  pickProject: () => ipcRenderer.invoke(CHANNELS.pickProject),
  openProject: (dir) => ipcRenderer.invoke(CHANNELS.openProject, dir),
  openSample: () => ipcRenderer.invoke(CHANNELS.openSample),
  snapshot: (path, force) => ipcRenderer.invoke(CHANNELS.snapshot, path, force ?? false),
  setClass: (path, veId, newClassString) =>
    ipcRenderer.invoke(CHANNELS.setClass, path, veId, newClassString),
  setSource: (path, span, text) => ipcRenderer.invoke(CHANNELS.setSource, path, span, text),
  previewUrl: (page, mode) => ipcRenderer.invoke(CHANNELS.previewUrl, page, mode),
};

contextBridge.exposeInMainWorld('ve', api);
