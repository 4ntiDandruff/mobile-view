// Zero-bloat loopback inotify extension reloader (PM2 daemon, <25MB RAM, 0% CPU idle)
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = 8897;
const HOST = '127.0.0.1';
const WATCH_DIR = __dirname;
const WATCHED_EXTS = new Set(['.js', '.css', '.html']);
const MAX_WAITING_CLIENTS = 32;

function isWatchedFile(relPath) {
  if (typeof relPath !== 'string' || relPath.trim() === '') return false;
  const norm = relPath.replace(/\\/g, '/').replace(/^\.\//, '');
  if (norm === 'manifest.json') return true;
  if (!norm.startsWith('src/')) return false;
  const ext = path.extname(norm).toLowerCase();
  return WATCHED_EXTS.has(ext);
}

function sendJson(res, statusCode, payload) {
  if (res.writableEnded || res.destroyed) return;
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
  const clientTimers = new Map();
  const watchers = [];
  let debounceTimer = null;

  function clearClientTimer(clientRes) {
    const t = clientTimers.get(clientRes);
    if (t) { clearTimeout(t); clientTimers.delete(clientRes); }
  }

  function notifyReload(file) {
    while (waitingClients.length > 0) {
      const clientRes = waitingClients.shift();
      clearClientTimer(clientRes);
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

  function registerWatcher(w, label) {
    w.on('error', (err) => {
      console.error(`[-] FSWatcher error (${label}):`, err && err.message ? err.message : err);
    });
    watchers.push(w);
  }

  if (attachFsWatch) {
    try {
      const rootWatcher = fs.watch(rootDir, { recursive: false }, (_ev, filename) => {
        if (filename === 'manifest.json') scheduleReload('manifest.json');
      });
      registerWatcher(rootWatcher, 'root');

      const srcDir = path.join(rootDir, 'src');
      if (fs.existsSync(srcDir)) {
        const srcWatcher = fs.watch(srcDir, { recursive: true }, (_ev, filename) => {
          if (filename) scheduleReload(`src/${filename}`);
        });
        registerWatcher(srcWatcher, 'src');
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
      if (waitingClients.length >= MAX_WAITING_CLIENTS) {
        const oldest = waitingClients.shift();
        if (oldest) { clearClientTimer(oldest); sendJson(oldest, 200, { reload: false }); }
      }
      waitingClients.push(res);
      const drop = () => {
        clearClientTimer(res);
        const idx = waitingClients.indexOf(res);
        if (idx !== -1) waitingClients.splice(idx, 1);
      };
      const waitTimer = setTimeout(() => {
        drop();
        sendJson(res, 200, { reload: false });
      }, 45000);
      clientTimers.set(res, waitTimer);
      res.on('close', drop);
      res.on('finish', drop);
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

  server.on('error', (err) => {
    console.error('[-] Dev watcher server error:', err && err.message ? err.message : err);
  });

  function close() {
    clearTimeout(debounceTimer);
    for (const w of watchers) {
      try { w.close(); } catch (_) {}
    }
    while (waitingClients.length > 0) {
      const c = waitingClients.shift();
      clearClientTimer(c);
      try { c.end(); } catch (_) {}
    }
    for (const t of clientTimers.values()) clearTimeout(t);
    clientTimers.clear();
    return new Promise((resolve) => server.close(() => resolve()));
  }

  return { server, notifyReload, close };
}

if (require.main === module) {
  const watcher = createWatcherServer({ attachFsWatch: true });
  watcher.server.listen(PORT, HOST, () => {
    console.log(`[*] Mobile View Dev Watcher running on http://${HOST}:${PORT}`);
  });
  const shutdown = () => watcher.close().finally(() => process.exit(0));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { isWatchedFile, createWatcherServer, MAX_WAITING_CLIENTS };
