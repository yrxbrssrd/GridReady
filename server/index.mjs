// Production server: serves the built app from dist/ and reserves /api for a future backend.
// Zero dependencies. Run `npm run build && npm start`. PORT defaults to 8080.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const port = Number(process.env.PORT ?? 8080);
// Behind nginx the /hackathon-oct-3/ prefix is already stripped. Locally, BASE_PATH lets the same build run as-is.
const base = (process.env.BASE_PATH ?? '/').replace(/\/?$/, '/');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.geojson': 'application/geo+json',
  '.mjs': 'text/javascript',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
};

// Optional handlers live in server/api/<name>.mjs and are loaded on first use.
const apiRoutes = { 'POST /api/assist': './api/assist.mjs', 'POST /api/briefing': './api/briefing.mjs' };

async function handleApi(req, res) {
  const route = apiRoutes[`${req.method} ${req.url.split('?')[0]}`];
  if (route) {
    try {
      const { default: handler } = await import(route);
      return await handler(req, res);
    } catch (err) {
      if (err?.code !== 'ERR_MODULE_NOT_FOUND') throw err;
    }
  }
  if (req.url === '/api/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end('{"ok":true}');
  }
  res.writeHead(404, { 'content-type': 'application/json' });
  res.end('{"error":"not found"}');
}

// Text assets are gzipped once per file version and kept in memory (the upstream nginx does not compress JS).
const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.geojson']);
const gzipCache = new Map();
async function gzipped(file, body) {
  const { mtimeMs } = await stat(file);
  const hit = gzipCache.get(file);
  if (hit && hit.mtimeMs === mtimeMs) return hit.gz;
  const gz = gzipSync(body, { level: 9 });
  gzipCache.set(file, { mtimeMs, gz });
  return gz;
}

async function serveStatic(req, res) {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  let file = join(root, path);
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
  } catch {
    file = join(root, 'index.html');
  }
  try {
    const body = await readFile(file);
    // Vite fingerprints everything under assets/, so it never changes: cache it for a year. Always revalidate the HTML.
    const cache = file.includes(`${join(root, 'assets')}`) ? 'public, max-age=31536000, immutable' : 'no-cache';
    const headers = { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': cache, vary: 'accept-encoding' };
    if (COMPRESSIBLE.has(extname(file)) && body.length > 1024 && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) {
      const gz = await gzipped(file, body);
      res.writeHead(200, { ...headers, 'content-encoding': 'gzip', 'content-length': gz.length });
      return res.end(gz);
    }
    res.writeHead(200, { ...headers, 'content-length': body.length });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('Not found. Run `npm run build` first.');
  }
}

createServer((req, res) => {
  if (base !== '/' && req.url.startsWith(base)) req.url = req.url.slice(base.length - 1);
  return req.url.startsWith('/api/') ? handleApi(req, res) : serveStatic(req, res);
})
  .listen(port, () => console.log(`Listening on http://localhost:${port}`));
