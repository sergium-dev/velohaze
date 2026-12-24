// A small web server for this folder, reachable from this computer only: node serve.mjs [port]
// Python's built-in server drops connections when a browser asks for many files at once, which left the page half loaded.
import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join, resolve, sep } from 'node:path'; import { fileURLToPath } from 'node:url';
const root = resolve(fileURLToPath(new URL('.', import.meta.url))), port = Number(process.argv[2]) || 8421;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.md': 'text/plain; charset=utf-8' };
const server = createServer(async (req, res) => {
  const say = (code, text) => { res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8' }); res.end(text); };
  if (req.method !== 'GET' && req.method !== 'HEAD') return say(405, 'Not allowed');
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); if (path.endsWith('/')) path += 'index.html';
    const file = resolve(join(root, path)); if (!file.startsWith(root + sep) || file.slice(root.length).split(sep).some((p) => p.startsWith('.'))) return say(404, 'Not found'); // stay in this folder, and skip hidden files
    const body = await readFile(file); res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'content-length': body.length, 'cache-control': 'no-cache' }); res.end(req.method === 'HEAD' ? undefined : body);
  } catch { say(404, 'Not found'); }
});
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Velohaze may already be running: http://localhost:${port}` : e.message); process.exit(1); });
server.listen(port, '127.0.0.1', () => console.log(`Velohaze is at http://localhost:${port}`));
