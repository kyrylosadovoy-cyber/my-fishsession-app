const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const files = { '/': ['index.html', 'text/html; charset=utf-8'], '/style.css': ['style.css', 'text/css; charset=utf-8'], '/app.js': ['app.js', 'text/javascript; charset=utf-8'], '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'], '/icon.png': ['icon.png', 'image/png'] };
files['/map.js'] = ['map.js', 'text/javascript; charset=utf-8'];
files['/store.js'] = ['store.js', 'text/javascript; charset=utf-8'];
files['/advisor.js'] = ['advisor.js', 'text/javascript; charset=utf-8'];
files['/weather.js'] = ['weather.js', 'text/javascript; charset=utf-8'];
files['/history.js'] = ['history.js', 'text/javascript; charset=utf-8'];
files['/i18n.js'] = ['i18n.js', 'text/javascript; charset=utf-8'];
files['/advice-i18n.js'] = ['advice-i18n.js', 'text/javascript; charset=utf-8'];
files['/sw.js'] = ['sw.js', 'text/javascript; charset=utf-8'];
files['/icon-192.png'] = ['icon-192.png', 'image/png'];
files['/icon-512.png'] = ['icon-512.png', 'image/png'];
const port = Number(process.env.PORT || 8080);
http.createServer((req, res) => {
  const item = files[req.url.split('?')[0]];
  if (!item || !['GET', 'HEAD'].includes(req.method)) { res.writeHead(404); res.end(); return; }
  fs.readFile(path.join(__dirname, item[0]), (err, data) => {
    if (err) { res.writeHead(500); res.end(); return; }
    res.writeHead(200, { 'Content-Type': item[1] });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
}).listen(port, '0.0.0.0', () => {
  console.log(`On this computer: http://localhost:${port}`);
  for (const entries of Object.values(os.networkInterfaces())) for (const entry of entries || []) {
    if (entry.family === 'IPv4' && !entry.internal) console.log(`On the local network: http://${entry.address}:${port}`);
  }
});
