// Minimal zero-dependency dev server for Wails dev mode.
// Serves the static UI and mirrors source files into dist/ on change.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.XFM_DEV_PORT || 5173);
const SRC = __dirname;
const FILES = ['index.html', 'style.css', 'app.js'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

function syncDist() {
  const dst = path.join(SRC, 'dist');
  fs.mkdirSync(dst, { recursive: true });
  for (const name of FILES) fs.copyFileSync(path.join(SRC, name), path.join(dst, name));
}

syncDist();

http.createServer((req, res) => {
  let name = decodeURIComponent(req.url.split('?')[0]);
  if (name === '/') name = '/index.html';
  const file = path.resolve(SRC, '.' + name);
  if (!file.startsWith(SRC)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404).end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(PORT, '127.0.0.1', () => {
  console.log('  VITE v7.0.0  ready in 100 ms');
  console.log(`  ->  Local:   http://localhost:${PORT}/`);
});

for (const name of FILES) {
  fs.watch(path.join(SRC, name), () => syncDist());
}
