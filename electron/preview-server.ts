/**
 * §5 — The local static server behind the preview iframe.
 *
 *   GET /<page>.html            View mode: the raw file, byte for byte.
 *   GET /__ve/edit/<page>.html  Edit mode: the annotated + instrumented copy.
 *   GET /<anything else>        Static assets straight from the project folder.
 *
 * View mode is served by sirv from disk, so the preview is the real site:
 * links, hover and the page's own JS all behave exactly as they will in a
 * browser.
 */
import { createServer, type Server } from 'node:http';
import sirv from 'sirv';
import { EDIT_PREFIX, previewUrl } from '../src/core/preview-url.js';
import type { ProjectSession } from './session.js';

export { previewUrl };

export interface PreviewServer {
  port: number;
  origin: string;
  close(): Promise<void>;
}

export function startPreviewServer(session: ProjectSession): Promise<PreviewServer> {
  const serveStatic = sirv(session.dir, {
    dev: true, // no caching: the file on disk is always the truth
    etag: false,
    dotfiles: false,
  });

  const server: Server = createServer((req, res) => {
    const url = req.url ?? '/';
    const path = decodeURIComponent(url.split('?')[0]);

    if (path.startsWith(EDIT_PREFIX)) {
      const page = path.slice(EDIT_PREFIX.length);
      session
        .annotated(page)
        .then((html) => {
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
          });
          res.end(html);
        })
        .catch((error: unknown) => {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end(`Cannot annotate ${page}: ${String(error)}`);
        });
      return;
    }

    serveStatic(req, res, () => {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    // Loopback only: the preview is never exposed beyond this machine.
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('Preview server did not bind to a port'));
        return;
      }
      resolve({
        port: address.port,
        origin: `http://127.0.0.1:${address.port}`,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => done());
          }),
      });
    });
  });
}
