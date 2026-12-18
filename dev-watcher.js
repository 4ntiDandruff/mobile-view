// Zero-bloat loopback inotify extension reloader (PM2 daemon, <25MB RAM, 0% CPU idle)
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = 8897;
const HOST = '127.0.0.1';
const WATCH_DIR = __dirname;
const WATCHED_EXTS = new Set(['.js', '.css', '.html']);

function isWatchedFile(relPath) {
  if (typeof relPath !== 'string' || relPath.trim() === '') return false;
  const norm = relPath.replace(/\\/g, '/').replace(/^\.\//, '');
  if (norm === 'manifest.json') return true;
  if (!norm.startsWith('src/')) return false;
  const ext = path.extname(norm).toLowerCase();
  return WATCHED_EXTS.has(ext);
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': '*'
  });
  res.end(JSON.stringify(payload));
}

function createWatcherServer(options = {}) {
  const rootDir = options.watchDir || WATCH_DIR;
  const attachFsWatch = options.attachFsWatch !== false;
  const waitingClients = [];
  const watchers = [];
  let debounceTimer = null;

  function notifyReload(file) {
    while (waitingClients.length > 0) {
      const clientRes = waitingClients.shift();
      try {
        sendJson(clientRes, 200, { reload: true, file });
      } catch (_) {}
    }
  }

  function scheduleReload(relPath) {
    if (!isWatchedFile(relPath)) return;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      const ts = new Date().toLocaleTimeString();
      console.log(`[${ts}] [INOTIFY] ${relPath} -> reload ${waitingClients.length} client(s)`);
      notifyReload(relPath);
    }, 250);
  }

  if (attachFsWatch) {
    try {
      const rootWatcher = fs.watch(rootDir, { recursive: false }, (_ev, filename) => {
        if (filename === 'manifest.json') scheduleReload('manifest.json');
      });
      watchers.push(rootWatcher);

      const srcDir = path.join(rootDir, 'src');
      if (fs.existsSync(srcDir)) {
        const srcWatcher = fs.watch(srcDir, { recursive: true }, (_ev, filename) => {
          if (filename) scheduleReload(`src/${filename}`);
        });
        watchers.push(srcWatcher);
      }
      console.log(`[+] Inotify attached: manifest.json + src/ (${rootDir})`);
    } catch (err) {
      console.error('[-] Failed to attach fs.watch:', err.message);
    }
  }

  const server = http.createServer((req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': '*'
      });
      res.end();
      return;
    }

    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED' });
      return;
    }

    const urlPath = (req.url || '/').split('?')[0];

    if (urlPath === '/wait-reload') {
      waitingClients.push(res);
      const drop = () => {
        const idx = waitingClients.indexOf(res);
        if (idx !== -1) waitingClients.splice(idx, 1);
      };
      req.on('close', drop);
      req.setTimeout(45000, () => {
        drop();
        if (!res.writableEnded) sendJson(res, 200, { reload: false });
      });
      return;
    }

    if (urlPath === '/ping') {
      sendJson(res, 200, {
        status: 'ok',
        service: 'mobile-view-watcher',
        uptime: process.uptime()
      });
      return;
    }

    sendJson(res, 404, { error: 'NOT_FOUND' });
  });

  function close() {
    clearTimeout(debounceTimer);
    for (const w of watchers) {
      try { w.close(); } catch (_) {}
    }
    while (waitingClients.length > 0) {
      const c = waitingClients.shift();
      try { c.end(); } catch (_) {}
    }
    return new Promise((resolve) => server.close(() => resolve()));
  }

  return { server, notifyReload, close };
}

if (require.main === module) {
  const { server } = createWatcherServer({ attachFsWatch: true });
  server.listen(PORT, HOST, () => {
    console.log(`[*] Mobile View Dev Watcher running on http://${HOST}:${PORT}`);
  });
}

module.exports = { isWatchedFile, createWatcherServer };
