/**
 * Bundles the Electron main process and preload with esbuild.
 *
 * The renderer is Vite's job (vite.config.ts); this handles the Node side.
 * Output is CJS because the package is ESM ("type": "module") and Electron's
 * preload must be CommonJS.
 */
import { build, context } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** @type {import('esbuild').BuildOptions} */
const shared = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  outdir: join(root, 'dist', 'electron'),
  outExtension: { '.js': '.cjs' },
  external: ['electron'],
  sourcemap: true,
  logLevel: 'info',
};

const entryPoints = [join(root, 'electron', 'main.ts'), join(root, 'electron', 'preload.ts')];

if (process.argv.includes('--watch')) {
  const ctx = await context({ ...shared, entryPoints });
  await ctx.watch();
  console.log('[electron] watching…');
} else {
  await build({ ...shared, entryPoints });
}
