// dist/ on http://127.0.0.1:9721
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(fileURLToPath(new URL('..', import.meta.url)), 'dist'), TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
createServer(async (q, r) => {
  const p = normalize(join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname))), f = p.endsWith(sep) ? join(p, 'index.html') : p;
  if (!f.startsWith(ROOT + sep)) { r.writeHead(403); r.end(); return; }
  try { const b = await readFile(f); r.writeHead(200, { 'content-type': TYPE[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(b); } catch { r.writeHead(404); r.end('Not found'); }
}).listen(Number(process.env.PORT || 9721), '127.0.0.1', () => console.log('http://127.0.0.1:9721'));
