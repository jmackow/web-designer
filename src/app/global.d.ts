import type { VeApi } from '../../electron/ipc.js';

declare global {
  interface Window {
    /** The preload bridge. The only way the UI reaches the filesystem. */
    ve: VeApi;
  }
}

export {};
