/**
 * Electron main process: one window, one open project, one preview server.
 */
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { join } from 'node:path';
import { CHANNELS, type ProjectState } from './ipc.js';
import { isDirectory } from './project.js';
import { previewUrl, startPreviewServer, type PreviewServer } from './preview-server.js';
import { ProjectSession } from './session.js';
import type { Span } from '../src/core/types.js';

const DEV_SERVER_URL = process.env.VE_DEV_SERVER_URL;

let window: BrowserWindow | null = null;
let session: ProjectSession | null = null;
let preview: PreviewServer | null = null;

function requireSession(): ProjectSession {
  if (!session) throw new Error('No project is open');
  return session;
}

async function openProject(dir: string): Promise<ProjectState> {
  if (preview) {
    await preview.close();
    preview = null;
  }
  session = await ProjectSession.open(dir);
  preview = await startPreviewServer(session);
  return { info: session.info, origin: preview.origin, scales: session.getScales() };
}

/** The sample site ships with the app so there is always something to open. */
function samplePath(): string {
  return join(app.getAppPath(), 'examples', 'sample-site');
}

function createWindow(): void {
  window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#0a0a0a',
    title: 'Visual HTML Editor',
    webPreferences: {
      // Bundled to CJS next to main.cjs by scripts/build-electron.mjs.
      preload: join(app.getAppPath(), 'dist', 'electron', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (DEV_SERVER_URL) {
    void window.loadURL(DEV_SERVER_URL);
    window.webContents.openDevTools({ mode: 'detach' });
  } else {
    void window.loadFile(join(app.getAppPath(), 'dist', 'renderer', 'index.html'));
  }

  // External links open in the user's browser, never inside the editor.
  window.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  window.on('closed', () => {
    window = null;
  });
}

function registerIpc(): void {
  ipcMain.handle(CHANNELS.pickProject, async () => {
    const result = await dialog.showOpenDialog({
      title: 'Open a website folder',
      properties: ['openDirectory'],
      buttonLabel: 'Open project',
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return openProject(result.filePaths[0]);
  });

  ipcMain.handle(CHANNELS.openProject, async (_event, dir: string) => {
    if (!(await isDirectory(dir))) throw new Error(`Not a folder: ${dir}`);
    return openProject(dir);
  });

  ipcMain.handle(CHANNELS.openSample, async () => openProject(samplePath()));

  ipcMain.handle(CHANNELS.snapshot, async (_event, path: string, force: boolean) =>
    requireSession().snapshot(path, force),
  );

  ipcMain.handle(
    CHANNELS.setClass,
    async (_event, path: string, veId: number, newClassString: string) =>
      requireSession().setClass(path, veId, newClassString),
  );

  ipcMain.handle(CHANNELS.setSource, async (_event, path: string, span: Span, text: string) =>
    requireSession().setSource(path, span, text),
  );

  ipcMain.handle(CHANNELS.previewUrl, async (_event, page: string, mode: 'view' | 'edit') => {
    if (!preview) throw new Error('No project is open');
    return previewUrl(preview.origin, page, mode);
  });
}

void app.whenReady().then(() => {
  registerIpc();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  void preview?.close();
  if (process.platform !== 'darwin') app.quit();
});

// TODO(M5): spawn the `claude` CLI here as a subprocess in session.dir and
// stream its output to the renderer; its editClass / editSource tools call
// ProjectSession.setClass / setSource, the same path the inspector uses.
