import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import handler from './api/workspace.js';

const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.xml': 'application/xml; charset=utf-8'
};
const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname === '/api/workspace') return handler(req, res);
  try {
    if (!/^\/[a-zA-Z0-9_.-]*$/.test(pathname) || pathname === '/..') throw new Error('Unknown file');
    const path = pathname === '/' ? '/index.html' : pathname;
    const data = await readFile(new URL('./public' + path, import.meta.url));
    res.writeHead(200, { 'Content-Type': mime[extname(path)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('Page not found.');
  }
});
server.listen(Number(process.env.PORT || 4178), '127.0.0.1', () => console.log('Bayline EHS running on port ' + server.address().port));
