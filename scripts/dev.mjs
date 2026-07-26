/**
 * `npm run dev` — Vite dev server for the renderer, esbuild in watch mode for
 * the Electron side, then launch Electron pointed at the dev server.
 */
import { spawn } from 'node:child_process';
import { createServer } from 'vite';
import { context } from 'esbuild';
import electronPath from 'electron';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const electronBuild = await context({
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  entryPoints: [join(root, 'electron', 'main.ts'), join(root, 'electron', 'preload.ts')],
  outdir: join(root, 'dist', 'electron'),
  outExtension: { '.js': '.cjs' },
  external: ['electron'],
  sourcemap: true,
  logLevel: 'warning',
});
await electronBuild.rebuild();
await electronBuild.watch();

const vite = await createServer({ configFile: join(root, 'vite.config.ts') });
await vite.listen();
const { port, host } = vite.config.server;
const url = `http://${host === true ? '0.0.0.0' : (host ?? 'localhost')}:${port}`;
vite.printUrls();

const child = spawn(String(electronPath), [root], {
  stdio: 'inherit',
  env: { ...process.env, VE_DEV_SERVER_URL: url, NODE_ENV: 'development' },
});

const shutdown = async (code = 0) => {
  await electronBuild.dispose();
  await vite.close();
  process.exit(code);
};

child.on('close', (code) => void shutdown(code ?? 0));
process.on('SIGINT', () => void shutdown(0));
process.on('SIGTERM', () => void shutdown(0));
